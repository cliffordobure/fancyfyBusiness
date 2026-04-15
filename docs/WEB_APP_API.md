# Supermarket POS — Web & Desktop API Contract

This document describes **every HTTP endpoint** exposed by `supermarket-pos-backend`, the **JSON bodies and responses** you should use when building the **web admin dashboard**, and how **real-time** updates work. Field types use TypeScript-style notation.

**Base URL (local):** `http://localhost:4000`  
**API prefix:** `/api`  
**Auth:** `Authorization: Bearer <accessToken>` (except `POST /api/auth/login`, bootstrap `POST /api/auth/register`, and `GET /health`).

---

## 1. Shared conventions

| Item | Rule |
|------|------|
| Money | Integer **`cents`** (e.g. `$12.34` → `1234`) |
| IDs | UUID strings |
| Dates | ISO-8601 in responses; query params use ISO date strings where noted |
| Errors | `{ "error": string }` or `{ "error": Zod flatten object }` with `4xx`/`5xx` |

### Roles

| Role | Typical UI |
|------|------------|
| `ADMIN` | Full users, settings, reports |
| `MANAGER` | Products, inventory, reports, refunds |
| `CASHIER` | POS checkout, own sales, customers create |

---

## 2. Authentication

### `POST /api/auth/login`

**Body:**

```json
{
  "email": "admin@shelfpro.local",
  "password": "ChangeMe123!"
}
```

**Response `200`:**

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "tokenType": "Bearer",
  "expiresIn": "7d",
  "user": {
    "id": "uuid",
    "email": "admin@shelfpro.local",
    "firstName": "System",
    "lastName": "Admin",
    "role": "ADMIN"
  }
}
```

Store `accessToken` (e.g. memory + `httpOnly` cookie via your BFF, or `localStorage` for SPA dev only).

---

### `POST /api/auth/register`

- **Allowed** if the database has **zero users** (first bootstrap → creates `ADMIN`), **or** if the request includes a valid **`ADMIN`** bearer token.

**Body:**

```json
{
  "email": "cashier1@store.com",
  "password": "minimum8chars",
  "firstName": "Jane",
  "lastName": "Doe",
  "role": "CASHIER"
}
```

`role` optional; defaults to `CASHIER` when an admin registers staff.

**Response `201`:** same shape as login (includes `accessToken` + `user`).

---

### `POST /api/auth/logout`

**Headers:** Bearer required.  
**Response `200`:** `{ "ok": true, "message": "..." }` — JWT is stateless; discard token on the client.

---

### `GET /api/auth/me`

**Response `200`:**

```json
{
  "id": "uuid",
  "email": "admin@shelfpro.local",
  "firstName": "System",
  "lastName": "Admin",
  "role": "ADMIN",
  "isActive": true,
  "createdAt": "2026-04-08T12:00:00.000Z"
}
```

Use on app load to populate the shell (name, role, avatar initials).

---

## 3. Users (`ADMIN` only)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/users` | List users |
| POST | `/api/users` | Create user |
| GET | `/api/users/:id` | Get one |
| PUT | `/api/users/:id` | Update |
| DELETE | `/api/users/:id` | Delete (not self) |

**POST / PUT body (subset optional on PUT):**

```json
{
  "email": "user@store.com",
  "password": "minimum8chars",
  "firstName": "Jane",
  "lastName": "Doe",
  "role": "MANAGER",
  "isActive": true
}
```

**List response:** array of user objects (no `passwordHash`).

---

## 4. Categories

**Auth:** Bearer. **Write:** `ADMIN`, `MANAGER`.

| Method | Path | Body |
|--------|------|------|
| GET | `/api/categories` | — |
| POST | `/api/categories` | `{ "name": "Dairy", "slug": "dairy", "sortOrder": 1 }` |
| PUT | `/api/categories/:id` | partial of same fields |
| DELETE | `/api/categories/:id` | — |

`slug`: lowercase letters, numbers, hyphens only.

---

## 5. Products

**Auth:** Bearer. **Write:** `ADMIN`, `MANAGER`.

| Method | Path | Notes |
|--------|------|--------|
| GET | `/api/products` | Query `?q=text` searches name, sku, barcode |
| POST | `/api/products` | Create |
| POST | `/api/products/import` | Bulk upsert by `sku` |
| GET | `/api/products/:id` | Detail + `category` |
| PUT | `/api/products/:id` | Update |
| DELETE | `/api/products/:id` | Delete |

**Product body (POST / import row):**

```json
{
  "categoryId": "uuid-or-null",
  "sku": "MLK-2L",
  "name": "Whole milk 2L",
  "unit": "btl",
  "barcode": "1234567890123",
  "priceCents": 349,
  "costCents": 220,
  "stock": 40,
  "lowStockAt": 10,
  "isActive": true
}
```

**Import body:**

```json
{
  "items": [ { "...product fields..." } ]
}
```

**Import response:**

```json
{
  "created": 2,
  "updated": 5,
  "errors": ["SKU-XX: message"]
}
```

**Web app:** map rows to a table editor; use `barcode` for scanner input field.

---

## 6. Inventory

**Auth:** Bearer. **PUT:** `ADMIN`, `MANAGER`.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/inventory` | All active products (+ category), stock snapshot |
| GET | `/api/inventory/low-stock` | `stock <= lowStockAt` |
| GET | `/api/inventory/:productId` | One product snapshot |
| PUT | `/api/inventory/:productId` | Set levels |

**PUT body:**

```json
{
  "quantityOnHand": 120,
  "lowStockAt": 15
}
```

`lowStockAt` optional.

---

## 7. Sales / POS

**Auth:** Bearer. All authenticated roles can create sales. **Refund:** `ADMIN`, `MANAGER`.

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/sales` | Checkout |
| GET | `/api/sales` | Admin/Manager: all (optional `?from=&to=` ISO). Cashier: own only |
| GET | `/api/sales/mine` | Explicit cashier list |
| GET | `/api/sales/:id` | Receipt detail |
| POST | `/api/sales/:id/refund` | Restock + mark `REFUNDED` |

**POST /api/sales body:**

```json
{
  "items": [
    {
      "productId": "uuid",
      "qty": 2,
      "lineDiscountCents": 0
    }
  ],
  "customerId": "uuid-optional",
  "paymentMethod": "CASH",
  "discountCents": 0,
  "notes": "optional"
}
```

`paymentMethod`: `CASH` | `CARD` | `MIXED` | `MPESA`.

Server computes **tax** from env `TAX_RATE_PERCENT` (default `8`) on subtotal after line discounts and sale discount. Creates **one** `Payment` row for the total (split payments → use `/api/payments/*` for extra rows).

**Response:** full `Sale` with `items`, `payments`, `cashier`, `customer`.

**Web admin tables:** bind `GET /api/sales` with date-range filters; detail drawer uses `GET /api/sales/:id`.

---

## 8. Payments

**Auth:** Bearer.

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/payments/mpesa` | Stub STK / record M-Pesa metadata |
| POST | `/api/payments/cash` | Extra cash tender toward a sale |
| POST | `/api/payments/card` | Card tender |
| GET | `/api/payments/:id` | Payment + nested `sale` |

**POST /api/payments/cash**

```json
{
  "saleId": "uuid",
  "amountCents": 5000
}
```

**POST /api/payments/mpesa**

```json
{
  "saleId": "uuid",
  "amountCents": 5000,
  "phone": "2547XXXXXXXX",
  "metadata": { "checkoutRequestId": "..." }
}
```

Response includes `_stub: true` until Daraja (or your PSP) is wired.

**POST /api/payments/card**

```json
{
  "saleId": "uuid",
  "amountCents": 5000,
  "cardLast4": "4242",
  "metadata": {}
}
```

---

## 9. Customers (loyalty)

**Auth:** Bearer. **POST:** also `CASHIER`. **PUT/DELETE:** `ADMIN`, `MANAGER`.

| Method | Path |
|--------|------|
| GET | `/api/customers` |
| POST | `/api/customers` |
| GET | `/api/customers/:id` |
| PUT | `/api/customers/:id` |
| DELETE | `/api/customers/:id` |

**Body:**

```json
{
  "name": "John Kamau",
  "phone": "+2547...",
  "email": "john@example.com",
  "loyaltyPoints": 0
}
```

`loyaltyPoints` is usually server-maintained (incremented on checkout when `customerId` is set).

---

## 10. Reports (`ADMIN`, `MANAGER`)

| Method | Path | Query |
|--------|------|--------|
| GET | `/api/reports/sales` | `?from=ISO&to=ISO` |
| GET | `/api/reports/daily` | `?date=YYYY-MM-DD` |
| GET | `/api/reports/monthly` | `?year=2026&month=4` |
| GET | `/api/reports/profit` | `?from=&to=` — uses `product.costCents` × qty |

**Sales report response (abbrev):**

```json
{
  "from": "2026-04-01T00:00:00.000Z",
  "to": "2026-04-30T23:59:59.999Z",
  "count": 42,
  "totalCents": 125000,
  "sales": [ { "id", "receiptNumber", "totalCents", "..." } ]
}
```

**Web app:** charts consume `totalCents`, `count`, and time buckets you derive client-side or extend API later.

---

## 11. Notifications (`ADMIN`, `MANAGER`)

### `POST /api/notifications/send`

```json
{
  "channel": "sms",
  "to": "+2547...",
  "body": "Low stock: Milk 2L"
}
```

`channel`: `sms` | `email` | `push`.  
**Response `202`:** `{ "id", "status": "queued", "message": "..." }` — provider integration is a stub.

---

## 12. Offline sync

**Auth:** Bearer. **Roles:** all staff.

### `POST /api/sync/upload`

Batch apply mutations from desktop / PWA offline queue.

```json
{
  "deviceId": "pos-register-1",
  "operations": [
    {
      "entity": "product",
      "op": "upsert",
      "entityId": "optional-uuid",
      "payload": {
        "sku": "X",
        "name": "Item",
        "unit": "ea",
        "priceCents": 100,
        "stock": 10,
        "lowStockAt": 2
      },
      "clientTs": 1712592000000
    }
  ]
}
```

Supported `entity` values: `product`, `inventory`, `sale` (limited), etc. See server implementation for exact replay rules.

**Response:**

```json
{
  "deviceId": "pos-register-1",
  "applied": 3,
  "appliedIds": ["product:upsert", "..."],
  "errors": [{ "op": {}, "error": "message" }]
}
```

### `GET /api/sync/download`

Query: `?since=ISO-8601` (default epoch).

**Response:**

```json
{
  "since": "...",
  "serverTime": "...",
  "categories": [],
  "products": [],
  "sales": []
}
```

**Web app:** admin “Devices & sync” page can poll this after POS sync.

---

## 13. AI / demand (placeholder)

### `GET /api/ai/forecast?days=30`

**Auth:** `ADMIN`, `MANAGER`.

Returns **heuristic** ranking of SKUs by units sold in the window (not a trained model). Use for “restock suggestions” UI until you plug a real model.

---

## 14. Real-time (Socket.io)

**Connect:** same host as API, e.g. `io('http://localhost:4000', { auth: { token: accessToken } })`.

**Server → client events:**

| Event | Payload (example) | When |
|-------|-------------------|------|
| `connected` | `{ ok: true }` | After auth |
| `sale:created` | `{ saleId, receiptNumber, totalCents }` | New sale |
| `inventory:updated` | `{ type, productId?, ... }` | Stock / product change |

**Web admin:** subscribe after login; refresh inventory grid or toast on `sale:created`.

**Scaling:** set `REDIS_URL` for future Redis adapter / pub-sub (single-node works without Redis).

---

## 15. Health

### `GET /health`

```json
{ "ok": true, "service": "supermarket-pos-api" }
```

---

## 16. Web app screen → endpoint map (quick reference)

| UI screen | Primary endpoints |
|-----------|-------------------|
| Login | `POST /api/auth/login`, `GET /api/auth/me` |
| Dashboard | `GET /api/reports/daily`, `GET /api/inventory/low-stock`, Socket listeners |
| Product catalog | `GET /api/products`, `GET /api/categories` |
| Product editor | `POST|PUT|DELETE /api/products`, optional `POST /api/products/import` |
| Stock management | `GET /api/inventory`, `PUT /api/inventory/:productId` |
| POS (web) | `GET /api/products?q=`, `POST /api/sales`, `POST /api/payments/*` |
| Sales history | `GET /api/sales`, `GET /api/sales/:id`, `POST /api/sales/:id/refund` |
| Customers | CRUD `/api/customers` |
| Staff | `/api/users` (admin) |
| Reports | `/api/reports/*` |
| Alerts / SMS | `POST /api/notifications/send` |
| Offline settings | `POST /api/sync/upload`, `GET /api/sync/download` |

---

## 17. Security checklist for production

- Set strong `JWT_SECRET`, HTTPS termination (reverse proxy).
- Move SQLite to **PostgreSQL** (`DATABASE_URL`) for concurrent writes.
- Wire **M-Pesa** in `payments.routes.ts` and **SMS/email** in `notifications.routes.ts`.
- Add rate limiting and audit log table for sensitive actions.
