## Context

`INFORME_CPU.md` §4 P0.2: un PDF de 10 000 filas cuesta 15–25 s de CPU en un lambda síncrono. Hoy el tope de filas de export (10 000) está **duplicado en 7 sitios** y **compartido entre `pdf` y `xlsx`**:

| Endpoint | Dónde vive el límite hoy |
|---|---|
| `payments/history` | `PDF_ROW_LIMIT` en `GetPaymentHistoryReportUseCase`; `limit: 10000` literal en `PaymentsController` |
| `expenses/report` | `PDF_ROW_LIMIT` en `GetExpensesReportUseCase`; `limit: 10000` literal en `ExpensesController` |
| kardex | `MAX_MOVEMENTS` en `InventoryMovementsController` (sin `limit` en el cuerpo del 409) |
| ledger estado de cuenta | `LEDGER_PDF_MAX_ROWS` en `ReportsController` |
| compras / pagos a proveedores / ventas por producto | `EXPORT_ROW_LIMIT` en 3 use cases + `EXPORT_ROW_LIMIT` en `ReportsController` |

Los use cases de payments/expenses reciben `forPdf` (true para pdf **y** xlsx; ver `isExport` en los controllers) y cargan **todas** las filas antes de comparar contra el tope. El frontend mapea `409 ReportTooLarge` en 6 servicios y varios mensajes hardcodean "10,000".

Restricción clave: XLSX es barato por fila; subir/bajar su tope no es el objetivo del informe. Sólo PDF debe bajar.

## Goals / Non-Goals

**Goals:**
- Tope PDF reducido (default 2 000) y tope XLSX intacto (10 000), aplicados de forma idéntica en los 7 endpoints (HU-1).
- Fuente única de verdad para ambos topes; cuerpo del 409 uniforme y retrocompatible (HU-1).
- UI que muestra el límite real y sugiere Excel cuando aplica (HU-2).
- Rechazo **antes** de `renderToBuffer`/`build*Workbook` (HU-1, criterio de seguridad de costo).

**Non-Goals:**
- Nuevo `format=csv` (no existe hoy; ver Open Questions).
- Endpoints `/export` dedicados con `maxDuration`/`memory` (resto de P0.1), bcrypt, Decimal, middleware, background jobs (P0.5, P1.x, P2.x).
- Reescribir los use cases para contar con `COUNT(*)` antes de hidratar filas (ver Open Questions; es una optimización aparte).
- Cambiar el tope de `format=json` (paginado, sin tope de export).

## Decisions

### D1. Módulo único de topes en `src/shared/infrastructure/http/exportLimits.ts` — HU-1
Exporta `PDF_ROW_LIMIT`, `XLSX_ROW_LIMIT` y `exportRowLimit(format: "pdf" | "xlsx"): number`.
- `XLSX_ROW_LIMIT = 10_000` (constante, sin override).
- `PDF_ROW_LIMIT` = `REPORT_PDF_ROW_LIMIT` (env, entero) acotado a `[100, XLSX_ROW_LIMIT]`; valor inválido/ausente → default **2 000**. Se resuelve una vez al cargar el módulo.

*Alternativas:* (a) constante fija sin env — rechazada: el valor es decisión de producto abierta, cambiarlo no debe requerir redeploy de código; (b) tabla `report_settings` administrable desde UI (patrón `pricing_settings`) — rechazada por ahora: migración + UI para un valor que cambia rara vez; queda como Open Question. El tope vive en `shared/infrastructure` (no en dominio) porque es política de transporte HTTP/costo, no regla de negocio.

### D2. Los use cases reciben el tope como número en vez de un booleano — HU-1
`forPdf` / `forExport` se reemplazan por `exportRowLimit?: number` (su presencia indica export). El controller lo resuelve con `exportRowLimit(format)`, de modo que la capa `application` no importa de `infrastructure`. El use case calcula `tooLarge = total > input.exportRowLimit` y devuelve también `total` para que el controller construya el 409 con `reportTooLargeResponse`. En compras/pagos a proveedores/ventas por producto, el fetch de export pide `exportRowLimit + 1` filas **del formato pedido** (hoy pide `EXPORT_ROW_LIMIT + 1`), por lo que un PDF sobre-tope ya no hidrata 10 001 filas para luego rechazarlo. En payments/expenses/kardex/ledger el dataset sigue cargándose completo (ver Non-Goals) pero **el rechazo ocurre antes del render**, que es el costo dominante.

*Alternativa:* dejar los use cases con `forPdf` y comparar en el controller — rechazada: reparte la regla en dos capas y mantiene el literal `10000` en controllers.

### D3. Cuerpo del 409 uniforme vía helper — HU-1, HU-2
`reportTooLargeResponse(format, limit, { suggestXlsx })` en el mismo módulo devuelve:

```json
{ "error": "ReportTooLarge", "limit": 2000, "format": "pdf", "suggestion": "xlsx" }
```

- `error` y `limit` se conservan → clientes actuales siguen funcionando (retrocompatible).
- `format` indica qué tope se excedió; `suggestion: "xlsx"` sólo cuando `format === "pdf"` **y** `total ≤ XLSX_ROW_LIMIT` (es decir, XLSX sí podría exportarlo). Con `format === "xlsx"` no hay `suggestion`.
- El cuerpo no incluye filas, conteo exacto ni rutas; sólo `limit`/`format`/`suggestion` (criterio de seguridad HU-1). El kardex, que hoy devuelve `tooLarge: true` sin `limit`, se alinea al mismo helper.

### D4. Orden de chequeos: guards primero, tope después, render al final — HU-1 (seguridad)
Se preserva el orden vigente: `requirePermission` → validación Zod → branch scoping (`resolveScopedBranchId`/`enforceBranchScope`) → carga de datos → **chequeo de tope** → render/workbook. El tope no se lee de la request (ni query ni body); un cliente no puede subirlo ni saltarlo.

### D5. Frontend: errores tipados con `limit` y `suggestion` — HU-2
Los 6 servicios que hoy lanzan `ReportTooLargeError` leen `limit`/`suggestion` del cuerpo y los exponen en el error (`err.limit`, `err.suggestion`, ambos opcionales para tolerar un backend viejo durante el rollout). Los bloques/hooks que muestran el toast construyen el texto con `err.limit` (formateado `es-MX`) y, si `suggestion === "xlsx"`, añaden "Descarga en Excel o aplica más filtros". Las reglas de capas se respetan: sin `fetch` ni lógica en `_components/`; el mensaje se arma en `_logic/` y se renderiza como texto plano.

### D6. Test guardián de números mágicos — HU-1
`tests/unit/modules/shared/infrastructure/http/noMagicExportLimit.test.ts` recorre los controllers/use cases de export y falla si aparece el literal `10000`/`10_000` en un contexto de límite de export fuera de `exportLimits.ts` (mismo estilo que `noReactPdfAtModuleLoad.test.ts`). Evita que un endpoint futuro reintroduzca un tope divergente.

## Risks / Trade-offs

- [Usuarios con exports PDF de 2 001–10 000 filas hoy exitosos pasarán a 409] → el cuerpo y la UI sugieren XLSX; el default es configurable por env sin redeploy de código; se comunica en notas de release.
- [Tope demasiado bajo para algún reporte contable que sólo se acepta en PDF] → `REPORT_PDF_ROW_LIMIT` permite subirlo hasta 10 000 por entorno; decisión de producto en Open Questions.
- [Valor de env inválido deja el límite en un extremo] → se acota a `[100, 10 000]` y cae al default 2 000 ante NaN/vacío; test unitario del parser.
- [payments/expenses/kardex/ledger siguen cargando todo el dataset antes de rechazar] → conocido y aceptado: el ahorro principal es no renderizar; el pre-conteo queda como mejora separada.
- [Servicios de frontend desplegados antes que el backend, o viceversa] → `limit`/`suggestion` son opcionales en el cliente y el backend conserva `error`+`limit`; ambos órdenes de deploy son seguros.
- [Tests existentes que asertan `limit: 10000`] → se actualizan en la misma tarea que cambia cada endpoint (ver `tasks.md`).

## Migration Plan

1. Mergear backend + frontend en un mismo PR contra `develop` (sin migraciones de BD).
2. Definir (opcional) `REPORT_PDF_ROW_LIMIT` en Vercel; sin definirla aplica 2 000.
3. Verificar en dev: PDF sobre-tope → 409 con `suggestion`; XLSX del mismo dataset → 200.
4. **Rollback:** poner `REPORT_PDF_ROW_LIMIT=10000` restaura el comportamiento previo sin tocar código; revert del PR como segunda opción.
5. Medición (manual, usuario, producción): Active CPU p95 de las rutas de export antes/después, anotar en este documento.

## Open Questions

1. **Valor del tope PDF: ¿1 000 o 2 000 (o por reporte)?** El informe (§4 P0.2, §6) lo marca como decisión de producto: ¿hay clientes que hoy exportan 10 000 filas en PDF? Se propone 2 000 como default configurable; confirmar con negocio y, si hace falta, medir cuántos exports reales de producción exceden 1 000/2 000.
2. **CSV:** el informe sugiere CSV (CPU ≈ 0) para volúmenes altos, pero no existe `format=csv`. ¿Se abre un change aparte? Mientras tanto la sugerencia es XLSX.
3. **¿Configuración administrable desde UI?** Hoy es env var. Si negocio quiere cambiarlo sin acceso a Vercel, habría que modelarlo como `report_settings` (patrón de `pricing_settings`).
4. **Pre-conteo (`COUNT(*)`) antes de hidratar** en payments/expenses/kardex/ledger para no cargar filas que se van a rechazar: ¿entra en este change o va aparte (afecta puertos de repositorio)?

## Medición local (dev/test, 2026-12-03)

> **Entorno: dev/test** (Supabase `qzzjpyepggwautckqeex`, `npm run dev`, Node 24.14.1). **No es producción** ni sustituye la medición de Active CPU p95 del paso 5 del Migration Plan (pendiente, usuario, ≥24 h de tráfico real). Sirve como proxy del orden de magnitud.

Endpoint `GET /api/v1/admin/expenses/report`, una sola sucursal, 2 500 gastos sintéticos (`__bench__`, ya borrados), sesión `admin@example.com`. CPU = delta de `ps cputime` del proceso `next dev`; wall = tiempo de la petición.

| Caso | Tope | HTTP | Wall | CPU |
|---|---|---|---|---|
| PDF, 2 500 filas (equivale al comportamiento previo) | 10 000 | 200 (1.4 MB) | ~23 s | ~28 s |
| PDF, 2 500 filas | 2 000 (default) | **409** `ReportTooLarge`, `limit:2000`, `suggestion:"xlsx"` | ~1.1 s | ~0.1 s |
| PDF, 1 788 filas (dentro del tope) | 2 000 | 200 (1.35 MB) | ~13 s | ~15 s |
| XLSX, 2 500 filas | 2 000 / 10 000 | 200 (0.8 MB) | ~1–1.8 s | ~0.1–0.2 s |

Lectura:
- El render PDF domina el costo: ~28 s de CPU para 2 500 filas contra ~0.1 s del rechazo 409 (el rechazo ocurre antes del render, D4).
- Aun dentro del tope, 1 788 filas cuestan ~15 s de CPU. Sugiere que **2 000 podría seguir siendo alto** para el plan Hobby/Fluid; es dato para la Open Question 1 (1 000 vs 2 000), no la resuelve.
- XLSX es ~100× más barato que PDF con el mismo dataset: respalda `suggestion:"xlsx"` y refuerza la Open Question 2 (CSV).
- Medido sólo en `expenses`; los otros 6 endpoints comparten el mismo `exportRowLimit` y render `@react-pdf/renderer`, pero no se midieron aquí.
- Dev server (compilación on demand, sin optimizaciones de build): los valores absolutos son pesimistas frente a producción; la proporción 409 vs render es lo relevante.
