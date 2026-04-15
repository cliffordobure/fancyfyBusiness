# Supermarket POS Backend Architecture (implementation map)

This repository implements the architecture you described: **one API** for **desktop POS** and **web admin**, with **JWT auth**, **role-based access**, **inventory**, **sales**, **payments (M-Pesa stub)**, **reports**, **notifications (stub)**, **offline sync**, **Socket.io** real-time events, and an optional **Redis** URL for future scaling.

## High-level diagram

```text
                    ┌─────────────────┐
                    │  API + Socket   │
                    │  Express :4000  │
                    └────────┬────────┘
                             │
              ┌──────────────┼──────────────┐
              ▼              ▼              ▼
        ┌──────────┐  ┌──────────┐  ┌──────────┐
        │  SQLite  │  │  Redis   │  │  (Future)│
        │  Prisma  │  │ optional │  │  Workers │
        └──────────┘  └──────────┘  └──────────┘
              ▲              ▲
              │              │
     Desktop POS app   Web admin (React/Vue/etc.)
```

## Services (mapped to code)

| Concept | Location |
|---------|----------|
| Auth & JWT | `src/routes/auth.routes.ts`, `src/middleware/auth.ts`, `src/utils/token.ts` |
| POS / sales | `src/routes/sales.routes.ts` |
| Inventory | `src/routes/inventory.routes.ts`, `src/routes/products.routes.ts` |
| Payments | `src/routes/payments.routes.ts` (M-Pesa = stub) |
| Reporting | `src/routes/reports.routes.ts` |
| Notifications | `src/routes/notifications.routes.ts` (stub) |
| Offline sync | `src/routes/sync.routes.ts` |
| Real-time | `src/lib/socket.ts` (events: `sale:created`, `inventory:updated`) |
| Demand heuristic | `src/routes/ai.routes.ts` (`GET /api/ai/forecast`) |

## Database (Prisma / SQLite)

Models: `User`, `Category`, `Product`, `Customer`, `Sale`, `SaleItem`, `Payment`, `NotificationLog`, `SyncCursor`.  
See `prisma/schema.prisma`.

## Endpoint index

All under `/api` as listed in `docs/WEB_APP_API.md` (auth, users, categories, products, inventory, sales, payments, customers, reports, notifications, sync, AI).

## Tech stack

- **Runtime:** Node.js + TypeScript (ESM)
- **HTTP:** Express
- **ORM:** Prisma (SQLite dev; swap `DATABASE_URL` for PostgreSQL in production)
- **Real-time:** Socket.io
- **Redis:** optional via `REDIS_URL` (`src/lib/redis.ts`)

## Next production steps

1. PostgreSQL + migrations in CI  
2. Daraja / PSP for **M-Pesa**  
3. SMS/email provider for notifications  
4. Redis + Socket.io adapter for multi-instance  
5. Structured audit log and rate limiting  
