# Supermarket POS Backend

REST API + Socket.io for supermarket **desktop POS** and **web admin**.

## Quick start

```bash
cp .env.example .env
npm install
npx prisma db push
npm run db:seed
npm run dev
```

- API: `http://localhost:4000`
- Default admin (from seed): `admin@shelfpro.local` / `ChangeMe123!` (override via `.env`)

## Docs

- **[WEB_APP_API.md](docs/WEB_APP_API.md)** — full endpoint list, JSON payloads, and web UI mapping  
- **[ARCHITECTURE.md](docs/ARCHITECTURE.md)** — how this maps to your system design  

## Scripts

| Script | Purpose |
|--------|---------|
| `npm run dev` | Dev server with reload |
| `npm run build` | Compile to `dist/` |
| `npm start` | Run compiled server |
| `npm run db:seed` | Bootstrap admin + sample data |
