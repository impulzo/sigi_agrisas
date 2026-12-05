## MODIFIED Requirements

### Requirement: Payment history report endpoint

El sistema SHALL exponer `GET /api/v1/admin/payments/history` que devuelve el historial con filtros y formatos `json`, `pdf` o `xlsx`. Requires `payments:report_read`.

Query params (todos opcionales excepto `format`):

- `format?: "json" | "pdf" | "xlsx"` (default `"json"`).
- `userId?: string` UUID — filtra abonos cuyo cobrador es ese usuario.
- `saleId?: string` UUID — filtra a una venta específica (cubre el "historial por ticket"). No matchea abonos a saldo general (`saleId=null`).
- `customerId?: string` UUID.
- `productId?: string` UUID — filtra abonos cuya venta incluye ese producto (JOIN `sales` → `sale_items`; `DISTINCT customer_payments.id`). Excluye automáticamente abonos a saldo general (no tienen venta a la que hacer join).
- `paymentMethodId?: string` UUID.
- `status?: string` (comma-separated `completed,cancelled`; default ambos).
- `from?: string` (ISO date YYYY-MM-DD; inclusive lower bound sobre `created_at`).
- `to?: string` (ISO date YYYY-MM-DD; inclusive upper bound).
- `branchId?: string` UUID (con branch scoping).
- `page?`, `pageSize?` (solo para `format=json`; `pageSize` default `50`, max `200`).

El `JOIN sales` interno usado para resolver `saleFolioCode`/`saleTotal`/`salePaidAmount`/`salePaymentStatus` SHALL ser un `LEFT JOIN` (antes `INNER JOIN`) para incluir abonos a saldo general en el historial; esos campos vienen `null` para esas filas.

Para `format=pdf` o `format=xlsx`: sin paginación. El tope de filas SHALL ser por formato y provenir de la capability `report-export-limits`: `format=pdf` usa `PDF_ROW_LIMIT` (default 2 000) y `format=xlsx` usa `XLSX_ROW_LIMIT` (10 000). Si excede el tope de su formato → HTTP 409 `{"error":"ReportTooLarge","limit":<tope del formato>,"format":"pdf|xlsx"}`; en `format=pdf` el cuerpo SHALL incluir además `"suggestion":"xlsx"` cuando el dataset no supera `XLSX_ROW_LIMIT`.

Para `format=pdf`: el PDF SHALL generarse con `@react-pdf/renderer`, devuelto con `Content-Type: application/pdf` y `Content-Disposition: attachment; filename="payments-history-YYYY-MM-DD.pdf"` (fecha del `generatedAt` UTC). El contenido SHALL agrupar visualmente las filas por ticket (`saleId`): un bloque de encabezado por ticket (folio de venta, cliente, Monto total, Saldo) seguido de las filas de sus abonos, antes de la sección de totales globales. **Los abonos a saldo general (`saleId=null`) SHALL agruparse en una sección separada con encabezado literal "Abonos a saldo general (sin ticket)"**, nunca colapsados entre sí bajo una key `null` compartida ni mezclados con los grupos por ticket. El encabezado del PDF SHALL incluir el logo del negocio (tamaño reducido, junto al título), la razón social (si está configurada), la dirección y el RFC del negocio, resueltos vía `toPdfIssuer` desde `TicketSettings` — mismo mecanismo de resolución y fallback que el logo (`public/logo.png` cuando no está configurado). Cuando dirección o RFC sean `null`, el encabezado SHALL omitir esa línea sin renderizar texto vacío. Los colores de tabla (encabezado, bordes, texto mutado) SHALL provenir de la paleta de marca compartida (`pdfTheme`), no de valores hex arbitrarios específicos de este módulo.

Para `format=xlsx`: el archivo SHALL generarse como workbook `.xlsx`, devuelto con `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` y `Content-Disposition: attachment; filename="payments-history-YYYY-MM-DD.xlsx"`. El contenido SHALL agrupar las filas por ticket con la misma estructura que el PDF (encabezado de ticket + filas de abonos + fila en blanco de separación), más la misma sección separada "Abonos a saldo general (sin ticket)", y una sección de totales globales al final de la hoja.

`PaymentHistoryReportDto` (JSON):

```json
{
  "generatedAt": "2026-06-06T18:23:00.000Z",
  "generatedBy": { "userId": "<uuid>", "email": "operator@example.com" },
  "filters": { "userId": null, "saleId": null, "customerId": null, "productId": null, "paymentMethodId": null, "status": ["completed"], "from": null, "to": null, "branchId": null },
  "items": [
    {
      "id": "<uuid>",
      "createdAt": "2026-06-05T...",
      "folioCode": "RECIBO-0042",
      "saleId": "<uuid>",
      "saleFolioCode": "VENTA-1024",
      "customerId": "<uuid>",
      "customerName": "Acme S.A.",
      "userId": "<uuid>",
      "userName": "Juan Pérez",
      "branchId": "<uuid>",
      "branchName": "Matriz",
      "paymentMethodCode": "EFECTIVO",
      "amount": "300.0000",
      "status": "completed",
      "saleTotal": "1000.0000",
      "salePaidAmount": "1000.0000",
      "salePaymentStatus": "paid",
      "saleDueAmount": "0.0000"
    }
  ],
  "totals": {
    "rowCount": 1,
    "completedCount": 1,
    "cancelledCount": 0,
    "totalAmountCompleted": "300.0000",
    "totalAmountCancelled": "0.0000"
  },
  "page": 1,
  "pageSize": 50,
  "total": 1
}
```

#### Scenario: PDF incluye logo del negocio
- **WHEN** un caller con `payments:report_read` solicita `?format=pdf`
- **THEN** el PDF generado incluye el logo del negocio (o el fallback por defecto) en el encabezado

#### Scenario: PDF usa colores de marca
- **WHEN** un caller con `payments:report_read` solicita `?format=pdf`
- **THEN** el color de fondo del encabezado de tabla del PDF corresponde a la paleta de marca compartida, no al azul `#1565C0` anterior

#### Scenario: PDF incluye dirección y RFC del negocio
- **WHEN** un caller con `payments:report_read` solicita `?format=pdf` y `TicketSettings.businessAddress`/`businessRfc` tienen valor
- **THEN** el encabezado muestra ambos datos junto al logo, sin desplazar el agrupamiento por ticket ni la sección de totales

#### Scenario: Historial incluye abonos a saldo general en sección separada
- **WHEN** el historial filtrado incluye 2 abonos por venta (tickets distintos) y 1 abono a saldo general
- **THEN** el PDF/XLSX muestra 2 grupos por ticket y 1 sección adicional "Abonos a saldo general (sin ticket)" con esa fila, nunca mezclados

#### Scenario: PDF excede el tope PDF pero cabe en XLSX
- **WHEN** el conjunto de abonos filtrado supera `PDF_ROW_LIMIT` (default 2 000) sin superar 10 000 y `format=pdf`
- **THEN** responde `409 {"error":"ReportTooLarge","limit":<PDF_ROW_LIMIT>,"format":"pdf","suggestion":"xlsx"}` sin invocar `renderToBuffer`

#### Scenario: XLSX del mismo dataset sigue permitido
- **WHEN** el conjunto de abonos filtrado supera `PDF_ROW_LIMIT` sin superar 10 000 y `format=xlsx`
- **THEN** responde `200` con el archivo xlsx adjunto
