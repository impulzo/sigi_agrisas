## Historia de Usuario

| # | Rol | Tarea | Motivo | Criterios de Aceptación | Criterios de Seguridad |
|---|---|---|---|---|---|
| 1 | Desarrollador/a mantenedor/a del panel | Como desarrollador/a, quiero que cada `route.ts` que sirve `pdf`/`xlsx` declare `export const maxDuration = 60`, para acotar el tiempo máximo de un export en Vercel sin cambiar URLs ni contratos | Un render PDF/XLSX descontrolado hoy puede correr hasta el techo por defecto (300 s) y quemar CPU activa sin límite; un techo explícito corta el costo de la cola larga | - Dado cada una de las 17 rutas de export, cuando se inspecciona el archivo, entonces declara `export const maxDuration = 60` como literal numérico<br>- Dado un export dentro del tope de filas (≤ 2 000 PDF / ≤ 10 000 XLSX), cuando se ejecuta en dev/test, entonces responde `200` en menos de 60 s<br>- Dado `format=json` en una ruta compartida (`/quotes/[id]`, `/inventory/kardex`), cuando se consulta, entonces su comportamiento no cambia (el techo sólo limita, no altera)<br>- Ninguna URL, query ni cuerpo de respuesta cambia | - No se modifica ningún guard (`requirePermission`, branch scoping) ni su orden<br>- El techo no se lee de la request<br>- Un export que excede 60 s responde error de plataforma sin filtrar datos ni trazas al cliente |
| 2 | Desarrollador/a mantenedor/a del panel | Como desarrollador/a, quiero que el test guardián `noReactPdfAtModuleLoad` también prohíba el import estático de `xlsx` en los entry points de export, para que ninguna ruta CRUD pague el init de `xlsx` en cold start | Hoy el guard sólo vigila `@react-pdf/renderer`; un `import * as XLSX` estático introducido en un controller reintroduciría ~56 ms de CPU por request no-export sin que nada falle | - Dado el código actual, cuando corre el guard, entonces pasa con ambos paquetes prohibidos<br>- Dado un import estático de `xlsx` en la cadena de un entry point, cuando corre el guard, entonces falla indicando la cadena de archivos<br>- `import type` e `import()` dinámico siguen permitidos<br>- Se verifica que el guard falla ante una violación sintética | - El test sólo lee archivos del repo, sin red ni escritura<br>- No se relaja ninguna regla existente de `react-pdf` |
| 3 | Desarrollador/a mantenedor/a del panel | Como desarrollador/a, quiero un test guardián que falle si un `route.ts` de export no declara `maxDuration`, para que un endpoint de export nuevo no vuelva a quedar sin techo | Sin guard, la próxima ruta de export se olvida del techo y la deuda reaparece (mismo criterio que el guard de topes de filas) | - Dado el repo actual, cuando corre el guard, entonces pasa para las 17 rutas<br>- Dado un `route.ts` que llama a un método de controller con export y no declara `maxDuration`, cuando corre, entonces falla con archivo y método<br>- El valor debe ser un literal numérico (Next lo exige analizable estáticamente), no una constante importada | - Test de sólo lectura sobre archivos del repo<br>- No introduce lista permisiva silenciosa: una ruta exenta debe nombrarse explícitamente con motivo |

> **Origen:** cierra el punto **P0.1** de `INFORME_CPU.md` (§4, estado 🟡 Parcial en §9.1). El `dynamic import` de `@react-pdf/renderer` y de los 14 `build*Workbook` ya está hecho (`reduce-cpu-serverless`). **Decisión del usuario (2026-12-03):** no crear URLs `/export` nuevas; `maxDuration` por ruta sobre los `route.ts` existentes. `memory` queda fuera (ver *What Changes*).
>
> **Nota INVEST:** 3 historias independientes. La 1 es configuración de runtime; la 2 y la 3 son guardias de regresión y pueden entregarse por separado.

---

## Why

El informe de CPU (`INFORME_CPU.md` §4 P0.1) pide aislar el costo de los exports del resto de las rutas. Dos de sus tres palancas ya están: `@react-pdf/renderer` y los workbooks `xlsx` se cargan con `import()` sólo dentro del bloque `pdf`/`xlsx`, de modo que las rutas de lista no pagan 130–250 ms de init. Faltan dos cosas:

1. **Techo de ejecución.** Ninguna ruta declara `maxDuration`, así que un export corre hasta el default de plataforma (300 s). Con `reduce-pdf-row-cap` el PDF ya está acotado en filas (medición local: ~28 s de CPU para 2 500 filas sin tope, ~15 s para 1 788 dentro del tope), pero nada acota el tiempo si un dataset, una consulta lenta o un render degenerado se alarga. Un techo de 60 s corta la cola larga con ~4× de margen sobre el peor caso medido.
2. **Guardia incompleta.** El test `noReactPdfAtModuleLoad` sólo prohíbe `@react-pdf/renderer`. Un `import * as XLSX from "xlsx"` estático en un controller (hoy hay 14 builders que lo hacen a nivel de módulo, correctamente aislados tras `import()`) reintroduciría ~56 ms de init en cada request no-export sin que ningún test falle.

El informe también propone endpoints `/export` dedicados con `memory: 3009`. Se descarta por dos razones: (a) los exports ya viven en `route.ts` propios que sirven `json|pdf|xlsx` por `?format=`, y mover los formatos a URLs nuevas rompería ~17 contratos, sus specs y los servicios de frontend sin beneficio adicional; (b) en Fluid Compute la memoria/CPU se configura a nivel de proyecto, no por función, y el plan registrado del proyecto es Hobby. El `change` previo `reduce-cpu-serverless` ya fijó "mismas URLs" como restricción y dejó `maxDuration` pendiente de baselines; este change lo retoma sin cambiar esa restricción.

## What Changes

- **`maxDuration` por ruta.** Añadir `export const maxDuration = 60;` (literal numérico; Next 14 exige que sea estáticamente analizable) a los 17 `route.ts` que invocan métodos de controller con export `pdf`/`xlsx`:
  - `expenses/report`, `payments/history`, `inventory/kardex`, `quotes/[id]`, `invoices/preview/pdf`
  - `reports/{account-statements, account-statements/[customerId], account-statements/[customerId]/payments/[paymentId]/receipt, cash-cut, customer-collections, inventory/by-department, inventory/stock, payments/history, purchases, purchases/provider-payments, sales-by-product, sales-cut}`
- **Guard de `xlsx`.** Extender `tests/unit/modules/shared/infrastructure/http/noReactPdfAtModuleLoad.test.ts` para que `FORBIDDEN` incluya `xlsx` además de `@react-pdf/renderer` en los mismos entry points (controllers, gateway y containers DI). Si algún entry point hoy los importa estáticamente, se corrige en este change.
- **Guard de `maxDuration`.** Nuevo test `noExportRouteWithoutMaxDuration.test.ts` que descubre los `route.ts` cuyo handler invoca un método de controller con export y falla (archivo + método) si no declaran `maxDuration` como literal numérico. Exenciones sólo por lista explícita con motivo.
- **Documentación de `memory` como acción manual.** Anotar en `INFORME_CPU.md` §9.1 y en `.env.example`/docs de despliegue que `memory`/vCPU se ajusta en el proyecto de Vercel (requiere Pro), fuera del código. Marcar P0.1 como cerrado en §9.1 y actualizar P0.2 (ya hecho por `reduce-pdf-row-cap`).
- **Sin cambios** de URLs, parámetros, cuerpos de respuesta, permisos, branch scoping, hooks ni servicios de frontend. **No BREAKING.**

## Capabilities

### New Capabilities
- `export-route-runtime-limits`: techo de ejecución (`maxDuration`) obligatorio y homogéneo en toda ruta que sirve exports `pdf`/`xlsx`, más los guardas de regresión que lo hacen cumplir y que prohíben imports estáticos de `@react-pdf/renderer` y `xlsx` en los entry points de export.

### Modified Capabilities
<!-- Ninguna: no cambia el comportamiento funcional de ningún endpoint; sólo el techo de plataforma. -->

## Impact

- **Código:** 17 archivos `app/api/v1/admin/**/route.ts` (1 línea c/u). Sin cambios en `src/modules/**` salvo que el guard de `xlsx` destape un import estático.
- **Tests:** `noReactPdfAtModuleLoad.test.ts` (extendido) y `noExportRouteWithoutMaxDuration.test.ts` (nuevo).
- **Docs:** `INFORME_CPU.md` §9.1 (P0.1 y P0.2).
- **Plataforma:** el techo baja de 300 s (default) a 60 s para estas rutas. Riesgo: un export legítimo que hoy tarda >60 s fallaría. Mitigado por el tope de filas (PDF ≤ 2 000, XLSX ≤ 10 000) y por la medición local (peor caso PDF ~13–15 s, XLSX 2 500 filas ~1–2 s); XLSX de 10 000 filas no está medido y se verifica en `tasks.md`.
- **Dependencias:** ninguna. **Migraciones / env vars:** ninguna.
- **Relación:** complementa a `reduce-pdf-row-cap` (archivado) y cierra P0.1 de `reduce-cpu-serverless` (archivado). No depende de la task 7.6 de ese change.
