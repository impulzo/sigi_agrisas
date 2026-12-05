## ADDED Requirements

### Requirement: Branch catalog pricing in a single response
The system SHALL expose `GET /api/v1/admin/branches/{id}/catalog-pricing`, requiring `products:read`, returning `{ "prices": ProductPriceDto[], "dosifications": ProductDosificationDto[] }`: every price of that branch and every product dosification, with `computedUnitPrice` derived from the branch default price and the current dosification surcharge, identical to the per-product endpoints. The handler SHALL validate the UUID, then enforce branch scope, then run the use case.

#### Scenario: Output matches the per-product endpoints
- **WHEN** a caller requests the branch pricing
- **THEN** for any product, its prices and dosifications equal those returned by the per-product `prices` and `dosifications` endpoints for the same `branchId`

#### Scenario: Product without a default price in the branch
- **WHEN** a dosification belongs to a product with no default price in that branch
- **THEN** it is returned with `computedUnitPrice: null` and `requiresDefaultPrice: true`

#### Scenario: Invalid id
- **WHEN** `{id}` is not a UUID
- **THEN** the response is 400

#### Scenario: Foreign branch without bypass
- **WHEN** the caller lacks `branches:access_all` and `{id}` differs from their branch
- **THEN** the response is 403

#### Scenario: Missing permission
- **WHEN** the caller lacks `products:read`
- **THEN** the response is 403

#### Scenario: Unknown branch
- **WHEN** `{id}` is a UUID that matches no branch and the caller passes branch scope
- **THEN** the response is 404
