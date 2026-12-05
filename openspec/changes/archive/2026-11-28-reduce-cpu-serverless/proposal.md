## Historia de Usuario

| # | Rol | Tarea | Motivo | Criterios de Aceptación | Criterios de Seguridad |
|---|---|---|---|---|---|
| 1 | Operador / Administrador (payments, expenses, inventory, quotes, billing) | Como operador, quiero que las rutas de listado y mutación no carguen PDF ni XLSX en arranque, para no pagar ese overhead en operaciones normales | Eliminar 130–250 ms de latencia innecesaria en rutas de mayor frecuencia | - `GET /payments` (sin `?format=`) responde sin cargar `@react-pdf/renderer` ni `xlsx`<br>- `?format=pdf` sigue generando PDF correctamente con dynamic import<br>- `?format=xlsx` genera workbook correctamente<br>- Requests concurrentes no provocan múltiples inicializaciones (Node module cache deduplica)<br>- Si dynamic import falla → 500 con mensaje claro, no 200 vacío<br>- Ningún test de PDF/XLSX existente rompe | - Mismos guards RBAC en handler de export (ej. `payments:report_read`)<br>- Branch scoping del export no se relaja<br>- Dynamic import no expone rutas de archivo del servidor en errores |
| 2 | Administrador / Operador con `customers:read` | Como administrador, quiero que el ledger de cuenta de cliente filtre por fecha y calcule `openingBalance` en SQL, para que clientes con historial grande no colapsen el lambda | Un cliente con 5 000+ movimientos descarga toda su historia al lambda antes de filtrar en JS | - `GET /account-statement?customerId=X&from=&to=` devuelve solo movimientos del rango; `openingBalance` = `SUM` SQL previo al `from`<br>- Sin movimientos previos → `openingBalance = 0`, lista vacía, sin error<br>- Sin filtro de fecha → funciona (devuelve todo o pagina con `take` máximo)<br>- `runningBalance` por línea coincide con `AccountLedgerBuilder` sobre los mismos datos (test de equivalencia)<br>- Movimiento con `createdAt === from` se incluye; `createdAt < from` va al openingBalance<br>- Cliente con 10k movimientos responde en <800 ms en Vercel | - Branch scoping preservado<br>- Permiso `customers:read` requerido<br>- `customerId` validado como UUID; `$queryRaw` con placeholders tipados, nunca interpolación de string |
| 3 | Operador de POS | Como operador de POS, quiero que los catálogos de arranque estables (métodos de pago, configuración de precios) se sirvan desde caché del servidor, para que el panel abra más rápido | El POS carga estos catálogos en cada sesión; sin caché cada arranque paga query + DTO + serialización | - Segunda petición dentro del TTL no genera query SQL<br>- `revalidateTag` tras POST/PATCH/DELETE invalida la caché del catálogo correspondiente<br>- La clave de caché incluye **todos** los query params que el controller lee<br>- pricing-settings es global; clave sin `branchId`<br>- Respuestas de error (4xx/5xx) del controller se devuelven tal cual (mismo status y body) y **nunca se cachean**<br>- **Folios NO se cachean**: `currentNumber` cambia con cada venta/cotización/abono y la UI lo usa para previsualizar el siguiente folio<br>- TTL expirado → refresco transparente sin error<br>- Cold cache → consulta BD normalmente | - `unstable_cache` server-side únicamente<br>- Guard RBAC (`requirePermission`) siempre fuera de la función cacheada<br>- `revalidateTag` solo en scope de mutaciones autorizadas por RBAC<br>- No cachear datos per-usuario ni respuestas de error |

---

## Why

El panel corre 100% en Vercel serverless (Node). Tres problemas distintos queman CPU y alargan tiempos de respuesta en las rutas más frecuentes del flujo POS y de reportes:

1. **Cold start inflado por librerías de exportación**: `@react-pdf/renderer` (80 ms init) y `xlsx` (56 ms init) se importan estáticamente en los controllers de CRUD. Cualquier lambda de payments, expenses, inventory, quotes o billing paga ese costo aunque el request no exporte nada. Con 32 archivos importando react-pdf estáticamente, el problema se replica en cada módulo.

2. **Ledger sin acotamiento en SQL**: `PrismaAccountStatementRepository.ledger()` hace dos `findMany` sin `take` ni filtro de fecha en SQL — toda la historia del cliente llega al lambda y se filtra en JS con `AccountLedgerBuilder`. Para clientes con historial largo (5k+ movimientos) esto es una bomba de latencia y memoria.

3. **Cero caché en catálogos calientes**: los endpoints que el POS consulta en cada arranque (folios `scope=POS`, métodos de pago, configuración de precios de dosificaciones) no tienen caché alguna. Cada sesión paga query + DTO + serialización innecesariamente. No existe ningún `unstable_cache` ni `revalidateTag` en el proyecto.

## What Changes

- **Dynamic import de `@react-pdf/renderer` y `xlsx`** en los 6 controllers que exportan (payments, expenses, inventory, quotes, billing, reports): el `import()` se mueve dentro del branch `if (format === "pdf" | "xlsx")`, fuera del top-level del módulo.
- **Dynamic import de los componentes `*Pdf.tsx`** (revisión 2026-11-27): el análisis contra `INFORME_CPU.md` encontró que los controllers seguían importando estáticamente `PaymentHistoryPdf`, `ExpensesReportPdf`, `KardexReportPdf`, `QuotePdf`, `InvoiceDocumentPdf` y 12 `*ReportPdf`, que a su vez importan `@react-pdf/renderer` (y `pdfStyles.ts` ejecuta `StyleSheet.create` al cargar). Resultado: las rutas CRUD seguían pagando el init de react-pdf en cada cold start. Esos componentes pasan también a `await import()` dentro del bloque PDF, y un test de grafo de imports impide que vuelva a pasar.
- **Tarea de línea base**: capturar Active CPU p95 en Vercel Observability antes y después del deploy, como pide la §5 del informe.
- **`PrismaAccountStatementRepository.ledger()`**: añadir filtro `createdAt: { gte: from, lte: to }` al `findMany` de ventas y pagos; calcular `openingBalance` como `SUM(total)` SQL con `createdAt < from` en una tercera query; eliminar el filtrado en JS del `AccountLedgerBuilder` para el ledger paginado.
- **`unstable_cache` en 2 endpoints de catálogos**:
  - `GET /api/v1/admin/payment-methods` (global; clave por `page`/`pageSize`/`includeInactive`)
  - `GET /api/v1/admin/settings/pricing` (global)
  - TTL: 60 s
  - `revalidateTag` en mutaciones (POST/PATCH/DELETE) de cada catálogo
  - Sólo se cachean respuestas `ok`; los errores del controller pasan intactos (status + body) y no se cachean.
- **Folios fuera del caché** (revisión 2026-11-27): el QA de regresión encontró que cachear `GET /folios` (a) muestra un `currentNumber` atrasado hasta 60 s en el POS, cotizaciones y la conversión, porque `allocateFolio` lo incrementa sin invalidar el tag; (b) expone ese valor viejo en `FolioEditModal`, donde un admin podría "corregirlo" hacia atrás y duplicar folios fiscales; (c) usaba una clave sin el `?branchId=` que el controller sí filtra. Se revierte `GET /folios` a lectura directa; se quitan los `revalidateTag("folios")` de sus mutaciones.

## Capabilities

### New Capabilities

- `cpu-optimization`: Conjunto de mejoras de rendimiento serverless — dynamic imports de librerías pesadas, acotamiento SQL del ledger, y caché de catálogos calientes del POS.

### Modified Capabilities

- `admin-folios`: se documenta explícitamente que `GET /folios` **no** se cachea en servidor (lectura siempre fresca de `currentNumber`).
- `admin-payment-methods`: `GET /payment-methods` agrega caché con tag; los handlers de mutación agregan `revalidateTag`.
- `settings-api`: el endpoint `GET /settings/pricing` agrega caché global con tag.
- `customers-api`: `ledger()` cambia el contrato de performance (misma respuesta, origen SQL en vez de JS).

## Impact

- **Archivos modificados (backend)**: `PaymentsController.ts`, `ExpensesController.ts`, `InventoryMovementsController.ts`, `QuotesController.ts`, `BillingController.ts`, `ReportsController.ts`, `PrismaAccountStatementRepository.ts`, `FoliosController.ts`, `PaymentMethodsController.ts`, `SettingsController.ts`.
- **Archivos modificados (route handlers)**: `app/api/v1/admin/payment-methods/route.ts`, `app/api/v1/admin/payment-methods/[id]/route.ts`, `app/api/v1/admin/settings/pricing/route.ts`. `app/api/v1/admin/folios/route.ts` y `app/api/v1/admin/folios/[id]/route.ts` quedan como en `develop` (se revierte el caché).
- **Sin cambios en dominio**: ningún use case ni entidad de dominio se toca.
- **Sin cambios en Prisma schema ni migraciones**.
- **Dependencias**: `unstable_cache` y `revalidateTag` son APIs de Next.js 14 ya disponibles; no se instala nada nuevo.
- **Tests afectados**: tests del ledger deben actualizarse para pasar rango de fechas; tests de controllers PDF/XLSX siguen pasando con mock del dynamic import.
