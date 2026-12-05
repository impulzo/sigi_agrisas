## 1. Línea base y medición previa (D1, Riesgos) — H1

- [x] 1.1 Declarar "dev/test" (`.env.local` → `qzzjpyepggwautckqeex`). Medir PDF de ~2 000 filas y **XLSX de 10 000 filas** en `GET /api/v1/admin/expenses/report` (seed temporal `__bench__`, mismo método que `reduce-pdf-row-cap`); registrar wall/CPU en `design.md`. Si XLSX 10 000 > ~40 s, detener y re-aprobar el valor (Open Question 1) antes de seguir. Borrar el seed al terminar y confirmar el conteo original.

## 2. maxDuration por ruta (D1, D2) — H1

- [x] 2.1 Añadir `export const maxDuration = 60;` en `expenses/report`, `payments/history`, `inventory/kardex`, `quotes/[id]` y `invoices/preview/pdf` (`app/api/v1/admin/**/route.ts`), sin tocar el resto del archivo.
- [x] 2.2 Añadir la misma línea en las 12 rutas de `reports/*`: `account-statements`, `account-statements/[customerId]`, `account-statements/[customerId]/payments/[paymentId]/receipt`, `cash-cut`, `customer-collections`, `inventory/by-department`, `inventory/stock`, `payments/history`, `purchases`, `purchases/provider-payments`, `sales-by-product`, `sales-cut`.
- [x] 2.3 Verificar con `git diff --stat` que cada ruta cambia exactamente 1–2 líneas y que no se modificó ningún guard ni su orden.

## 3. Guards de regresión (D3, D4) — H2, H3

- [x] 3.1 Extender `tests/unit/modules/shared/infrastructure/http/noReactPdfAtModuleLoad.test.ts`: `FORBIDDEN` pasa a lista `["@react-pdf/renderer", "xlsx"]` y el `it.each` cubre entry point × paquete; renombrar el `describe` a algo neutral. Confirmar que pasa con el código actual (probado: 13/13 con `xlsx`).
- [x] 3.2 Añadir al mismo test un caso sintético (fixture temporal bajo `tests/fixtures/` o archivo generado en `os.tmpdir()`) con un import estático de `xlsx` encadenado a un entry point de prueba, que demuestre que el guard falla y reporta la cadena. Los `import type` e `import()` no deben fallar.
- [x] 3.3 Crear `tests/unit/modules/shared/infrastructure/http/noExportRouteWithoutMaxDuration.test.ts` según D4: descubrir métodos de controller con `renderToBuffer`/`Workbook`, descubrir `route.ts` que los invocan, exigir `export const maxDuration = 60` literal, mensaje con archivo + método, lista `EXEMPT` con motivo obligatorio (vacía), aserción `descubiertas >= 17`.
- [x] 3.4 Verificar que 3.3 **falla** quitando temporalmente `maxDuration` de una ruta y con un valor `120` y con una constante importada (restaurar después), y que pasa con las 17 rutas actualizadas.

## 4. Verificación

- [x] 4.1 `npm run build` y `npx tsc --noEmit` en verde con Node de `.nvmrc`; `npm test` completo en verde (en especial `noReactPdfAtModuleLoad`, `noMagicExportLimit`, `exportLimits`).
- [x] 4.2 Con dev server (declarar "dev/test", sesión `admin@example.com`): confirmar `200` en un PDF y un XLSX dentro del tope y `409 ReportTooLarge` sobre el tope en `/expenses/report`; `format=json` de `/inventory/kardex` y `/quotes/[id]` sin cambios. Probar que `?maxDuration=300` se ignora.
- [x] 4.3 `qa-verify` sobre el diff contra CLAUDE.md y la spec `export-route-runtime-limits`.

## 5. Cierre de P0.1 en documentación

- [x] 5.1 Actualizar `INFORME_CPU.md` §9.1: P0.1 → ✅ (import dinámico, guard `react-pdf`+`xlsx`, `maxDuration` 60 por ruta; endpoints `/export` nuevos y `memory` por función **descartados** con su motivo) y P0.2 → ✅ (`reduce-pdf-row-cap`, con 7.6 pendiente de producción).
- [x] 5.2 Anotar en §9.4/§9.5 del informe que `memory`/vCPU es ajuste de proyecto en Vercel (Pro) y queda como acción manual del usuario, y actualizar "Próximo paso" a P1.4 → P0.5.
- [ ] 5.3 (Manual, usuario — producción) Tras el deploy, registrar duraciones y Active CPU p95 de las rutas de export en Vercel Observability junto con la tabla 9.4; confirmar si el plan sigue siendo Hobby (Open Question 2).
