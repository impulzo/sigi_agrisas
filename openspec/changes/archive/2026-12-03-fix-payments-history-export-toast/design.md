## Context

Patrón defectuoso en los hooks de exportación:

```ts
// usePaymentsHistory.exportPdf / useExpensesReport.exportPdf
try { ...download... } catch (err) { setExportError(err as Error); } finally { setIsExporting(false); }
```

La página original asumía que el hook relanza (`try { await exportPdf() } catch (err) { setToastError(err.message) }`). Como no relanza, ese `catch` nunca corre y `exportError` no se lee: el usuario no ve nada. Comprobado en navegador (dev/test): con el 409 interceptado, el clic en "Descargar PDF" no mostraba mensaje.

Referencia de patrón correcto en el repo: `SalesByProductPage` lee `exportError` del hook y lo renderiza.

## Goals / Non-Goals

**Goals:** que el error de exportación llegue al usuario en historial de abonos y reporte de gastos, con una única vía de error y test de regresión.

**Non-Goals:** cambiar contratos HTTP, mover el estado de error de capa, rediseñar el toast (posición, autodescarte), tocar `sales-cut`/`inventory`/`collections`.

## Decisions

### D1. Renderizar `exportError` en la página; no relanzar en el hook
El hook ya expone `exportError` en su contrato (`usePaymentsHistory.ts:13`) y `SalesByProductPage` lo consume. Cambiar el hook para relanzar rompería ese contrato y los tests de los hooks.
*Alternativa descartada:* relanzar desde el hook — obliga a mantener estado y excepción a la vez y desalinea con `SalesByProductPage`.

### D2. Eliminar el `try/catch` muerto y `toastError`
Con el hook como única fuente, `toastError` y los `catch` sobran. Aplicado en ambas páginas: el toast usa sólo `exportError`.

### D3. Test de regresión por página
Un test que pasa `exportError = new ReportTooLargeError({limit:2000, format:"pdf", suggestion:"xlsx"})` y comprueba el `role="alert"` con el texto completo, más uno sin error. Verificado: el primero falla sin la corrección.

## Risks / Trade-offs

- [El toast no se oculta solo (preexistente)] → fuera de alcance; `exportError` se limpia en el siguiente intento de exportar.
- [Corrección aplicada antes de aprobar el proposal] → es un cambio de 3 líneas ya cubierto por tests; si el proposal se rechaza, se revierte con `git checkout -- <página>` y se borran los 2 tests.

## Migration Plan

PR contra `develop`, sin migraciones ni variables de entorno. Rollback: revert del PR.

## Open Questions (resueltas)

1. Alcance: el usuario aprobó extender a `SalesCutPage`, `InventoryPage` y `GlobalCollectionsView` (tareas 4.x). `SalesByProductPage` ya renderiza `exportError`; `LedgerPage` y `AccountStatementsPage` no usan `exportError` en su hook y no se tocan.
2. Helper compartido `ExportErrorToast`: no se crea. Cinco toasts de 5 líneas no justifican una molecule nueva en este change; queda como refactor opcional futuro.
