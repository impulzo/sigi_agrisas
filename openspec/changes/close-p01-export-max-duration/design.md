## Context

`INFORME_CPU.md` §4 P0.1 pide separar el costo de export (PDF/XLSX) del resto de las rutas. Estado verificado el 2026-12-03:

- **Hecho** (`reduce-cpu-serverless`): `@react-pdf/renderer` y los 14 `build*Workbook` (que importan `xlsx` a nivel de módulo) se cargan con `await import(...)` dentro del bloque `pdf`/`xlsx` de cada controller. Las rutas de lista no pagan su init.
- **Guard actual:** `tests/unit/modules/shared/infrastructure/http/noReactPdfAtModuleLoad.test.ts` recorre el grafo de imports estáticos de 13 entry points (7 controllers/gateway + 6 containers DI) y sólo prohíbe `@react-pdf/renderer`. Se probó con una copia temporal prohibiendo `xlsx`: **los 13 entry points pasan hoy**, así que extenderlo no obliga a corregir código.
- **Rutas de export:** 17 `route.ts` bajo `app/api/v1/admin/` invocan métodos de controller que renderizan PDF/XLSX (`expensesController.report`, `paymentsController.history`, `inventoryMovementsController.getKardex`, `quotesController.getById`, `billingController.previewPdf` y 12 métodos de `reportsController`). Varias sirven además `format=json` (listados de la UI).
- **Techo de ejecución:** ninguna ruta declara `maxDuration`; `vercel.json` sólo tiene un cron. Aplica el default de plataforma (300 s).
- **Plataforma:** Next.js 14.2.35, Node 24 en Vercel, Fluid Compute. El plan registrado es Hobby. En Fluid, `memory`/vCPU es ajuste de proyecto, no por función.
- **Mediciones locales** (dev/test, `reduce-pdf-row-cap`, 2026-12-03): PDF 1 788 filas ≈ 13 s wall / 15 s CPU; PDF 2 500 filas sin tope ≈ 23 s / 28 s; XLSX 2 500 filas ≈ 1–2 s. XLSX de 10 000 filas **no está medido**.

Historias de `proposal.md`: **H1** (maxDuration por ruta), **H2** (guard `xlsx`), **H3** (guard de `maxDuration`).

## Goals / Non-Goals

**Goals:**
- Que toda ruta que sirve export tenga un techo explícito de 60 s, sin cambiar URLs, parámetros, cuerpos ni permisos (H1).
- Que un import estático de `xlsx` en la cadena de arranque de un controller/container rompa el build de tests (H2).
- Que una ruta de export nueva sin `maxDuration` rompa el build de tests (H3).
- Cerrar P0.1 en `INFORME_CPU.md` y dejar `memory` documentado como acción manual.

**Non-Goals:**
- Endpoints `/export` nuevos (descartado por el usuario; rompería ~17 contratos).
- Configurar `memory`/vCPU por función (no existe en Fluid; es ajuste de proyecto, requiere Pro).
- Mover el render a background/queue (P2.1) ni bajar `maxDuration` por debajo de lo medido.
- Cambiar topes de filas (`reduce-pdf-row-cap`) ni el default de 2 000.
- Añadir `maxDuration` a rutas que no exportan.

## Decisions

### D1. `export const maxDuration = 60` literal en cada `route.ts` de export — responde a H1
Next 14 lee `maxDuration` del módulo de la ruta y exige que sea un literal analizable estáticamente: no admite una constante importada ni una expresión. Por eso se repite el literal `60` en los 17 archivos, en lugar de centralizarlo en `exportLimits.ts`. La consistencia la garantiza el guard de H3, no el sistema de módulos.

*Por qué 60 s:* el peor caso medido dentro del tope es ~15 s de CPU (PDF de ~1 800 filas), es decir ~4× de margen; y baja el techo desde 300 s, que es el costo real que se quiere cortar. Una consulta o render degenerado ya no puede consumir 5 min de Active CPU.
*Alternativas descartadas:*
- (a) `maxDuration` en `vercel.json` (`functions` por glob) — rechazada: duplica configuración fuera del archivo de la ruta y no la ve el guard.
- (b) Valor distinto por ruta — rechazada por ahora: sin baselines de producción no hay base para diferenciar; el guard exige el mismo valor y un cambio requiere tocar el test y la spec.
- (c) 300 s (default) — rechazada: no acota nada.

### D2. El techo vive en rutas compartidas con `json` sin efecto funcional — responde a H1 (AC: `json` no cambia)
`/quotes/[id]`, `/inventory/kardex` y las rutas de reportes sirven `json` y export. `maxDuration` es sólo un tope superior del invocation: no altera la ruta rápida de `json` ni su respuesta. Se acepta que el tope de 60 s también aplique al `json` de esas rutas, porque ninguna lo necesita.

### D3. Guard de H2: extender `FORBIDDEN` a una lista, sin cambiar el algoritmo
Se reemplaza `const FORBIDDEN = "@react-pdf/renderer"` por una lista `["@react-pdf/renderer", "xlsx"]` y el `it.each` se ejecuta por (entry point × paquete). Se conserva la regla: sólo cuentan imports estáticos de runtime; `import type` e `import()` quedan permitidos. Un caso sintético (archivo temporal con `import * as XLSX from "xlsx"` encadenado a un entry point de prueba) comprueba que el guard falla y reporta la cadena.
*Alternativa descartada:* un segundo archivo de test casi idéntico — rechazada por duplicar el recorrido del grafo.

### D4. Guard de H3: descubrir rutas de export en vez de mantener una lista de 17 rutas
Nuevo test `tests/unit/modules/shared/infrastructure/http/noExportRouteWithoutMaxDuration.test.ts`:
1. Recorre `src/modules/*/infrastructure/http/*Controller.ts`, y por cada método de clase cuyo cuerpo contiene `renderToBuffer` o `Workbook` (incluye los que cargan con `import()`), registra `<instanciaLowerCamel>.<método>`.
2. Recorre `app/api/v1/**/route.ts` y selecciona los que invocan alguno de esos pares.
3. Exige que cada uno tenga `export const maxDuration = <literal numérico>` y que el valor sea `60`.
4. Falla con archivo y método. Exenciones sólo por un arreglo `EXEMPT` con la ruta y un motivo obligatorio; inicia vacío.

Se comprobó que este descubrimiento devuelve exactamente las 17 rutas esperadas. *Alternativa descartada:* lista fija de 17 rutas — rechazada porque no detecta la ruta nueva, que es justo el caso que H3 quiere cubrir. *Trade-off:* el descubrimiento es heurístico (regex/AST sobre nombres); si un controller cambia de convención de nombres, el test debe actualizarse. Se mitiga con una aserción de cardinalidad mínima (≥ 17) para que un descubrimiento que "no encuentra nada" no pase en verde.

### D5. `memory` no se implementa; se documenta
En Fluid Compute no hay `memory` por función. Se anota en `INFORME_CPU.md` §9.1 que el ajuste (si se quiere) es de proyecto en Vercel, requiere plan Pro y queda como acción manual del usuario junto con la medición de p95 en producción (ya pendiente en 9.4).

### Criterios de Seguridad reflejados
- **No se toca ningún guard.** Los cambios son una línea `export const maxDuration` por archivo; `requirePermission`, validación Zod, branch scoping y su orden quedan intactos (H1).
- **El techo no se lee de la request.** Es un literal de módulo; ningún query/header/body puede modificarlo (H1).
- **Fallo por timeout sin fuga.** La plataforma responde su error estándar al exceder 60 s; no hay cuerpo de aplicación con filas ni trazas (H1).
- **Tests de sólo lectura.** Los dos guards leen archivos del repo y no usan red ni escriben (H2, H3). Las exenciones deben nombrarse con motivo; no hay lista permisiva silenciosa (H3).

## Risks / Trade-offs

- [Un export legítimo tarda más de 60 s] → El tope de filas (PDF ≤ 2 000, XLSX ≤ 10 000) y la medición local (peor caso PDF ~15 s) dan ~4× de margen. XLSX de 10 000 filas no está medido: se mide en dev/test antes de cerrar (tarea 4.2) y, si supera ~40 s, se sube el valor por spec antes de merge. Rollback: quitar la línea de la ruta afectada.
- [Dev server sobreestima los tiempos] → Se toman como cota pesimista; producción con build optimizado y Fluid debería ser más rápida.
- [`maxDuration` aplicado a rutas con `json` rápido] → Es sólo techo; no hay costo en el camino rápido (D2).
- [Guard heurístico de H3 se vuelve obsoleto o genera falsos positivos] → Aserción de cardinalidad mínima y mensajes con archivo/método; las excepciones son explícitas.
- [El literal `60` queda repetido en 17 archivos] → Aceptado por la restricción de análisis estático de Next; el guard impide divergencias.
- [Se interpreta "P0.1 cerrado" como "memory configurada"] → La nota en `INFORME_CPU.md` §9.1 dice explícitamente que `memory` queda fuera y por qué.

## Migration Plan

1. Medir XLSX de 10 000 filas en dev/test (tarea 4.2) para confirmar que 60 s tiene margen.
2. Añadir `maxDuration` en las 17 rutas y los dos guards; correr la suite completa y `npm run build`.
3. PR contra `develop`. Al desplegar no hay migraciones ni variables de entorno.
4. **Rollback:** revert del PR, o quitar la línea `maxDuration` de una ruta puntual (vuelve al default de plataforma).
5. Medición posterior (manual, usuario): Active CPU p95 y duraciones de las rutas de export en Vercel Observability, junto con 9.4 del informe.

## Open Questions

1. ¿Se quiere un valor distinto para XLSX de 10 000 filas si la medición de 4.2 lo exige (p. ej. 120 s)? Hoy el guard exige 60 en todas; cambiar el valor requiere tocar la spec y el test a la vez.
2. ¿El plan de Vercel sigue siendo Hobby? La respuesta decide si algún día tiene sentido configurar `memory`/vCPU de proyecto (fuera de este change).

## Medición previa (dev/test, 2026-12-03) — tarea 1.1

> **Entorno: dev/test** (Supabase `qzzjpyepggwautckqeex`, `next dev`, Node 24). No es producción. 10 000 gastos sintéticos `__bench__` en una sucursal (ya borrados; test volvió a 108 gastos). Endpoint `GET /api/v1/admin/expenses/report`, sesión `admin@example.com`; CPU = delta de `ps cputime` del proceso.

| Caso | HTTP | Wall | CPU |
|---|---|---|---|
| XLSX, 10 000 filas (tope exacto) | 200 (3.1 MB) | ~1.6–2.1 s | ~0.3–0.5 s |
| PDF, 1 789 filas (dentro del tope) | 200 (1.35 MB) | ~13 s | ~15.7 s |
| PDF, 10 000 filas | 409 `ReportTooLarge` | ~2.2 s | ~0.2 s |

Lectura: el peor caso que puede ocurrir dentro de los topes vigentes es el PDF de ~2 000 filas (~13–16 s), ~4× por debajo de 60 s. XLSX en su tope máximo ocupa ~2 s. **El valor 60 se mantiene**; la Open Question 1 queda resuelta (no hace falta un valor distinto para XLSX).
