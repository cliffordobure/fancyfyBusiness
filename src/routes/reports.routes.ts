import { Router } from "express";
import { Role, SaleStatus } from "../models/enums.js";
import { Product, Sale } from "../models/index.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { oid } from "../lib/objectId.js";

const router = Router();

router.use(authenticate);
router.use(requireRole(Role.ADMIN, Role.MANAGER));

function range(req: { query: Record<string, unknown> }) {
  const from = req.query.from
    ? new Date(String(req.query.from))
    : new Date(Date.now() - 30 * 864e5);
  const to = req.query.to ? new Date(String(req.query.to)) : new Date();
  return { from, to };
}

router.get("/sales", async (req, res) => {
  const { from, to } = range(req);
  const sales = await Sale.find({
    createdAt: { $gte: from, $lte: to },
    status: SaleStatus.COMPLETED,
  })
    .select(
      "receiptNumber totalCents subtotalCents taxCents discountCents paymentMethod createdAt"
    )
    .sort({ createdAt: -1 })
    .lean();

  const out = sales.map((s) => {
    const row = s as Record<string, unknown> & { _id: unknown };
    const { _id, ...rest } = row;
    return { id: String(_id), ...rest };
  });
  const sum = out.reduce(
    (a, s) => a + Number((s as Record<string, unknown>).totalCents ?? 0),
    0
  );
  res.json({ from, to, count: out.length, totalCents: sum, sales: out });
});

router.get("/daily", async (req, res) => {
  const day = req.query.date
    ? new Date(String(req.query.date))
    : new Date();
  const start = new Date(day);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const sales = await Sale.find({
    createdAt: { $gte: start, $lt: end },
    status: SaleStatus.COMPLETED,
  }).lean();
  const totalCents = sales.reduce((a, s) => a + s.totalCents, 0);
  res.json({
    date: start.toISOString().slice(0, 10),
    count: sales.length,
    totalCents,
  });
});

router.get("/monthly", async (req, res) => {
  const y = Number(req.query.year) || new Date().getFullYear();
  const m = Number(req.query.month) || new Date().getMonth() + 1;
  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 1);

  const sales = await Sale.find({
    createdAt: { $gte: start, $lt: end },
    status: SaleStatus.COMPLETED,
  }).lean();
  const totalCents = sales.reduce((a, s) => a + s.totalCents, 0);
  res.json({ year: y, month: m, count: sales.length, totalCents });
});

router.get("/profit", async (req, res) => {
  const { from, to } = range(req);
  const sales = await Sale.find({
    createdAt: { $gte: from, $lte: to },
    status: SaleStatus.COMPLETED,
  }).lean();

  const idSet = new Set<string>();
  for (const s of sales) {
    for (const i of s.items) {
      idSet.add(i.productId);
    }
  }

  const oids = [...idSet]
    .map((id) => oid(id))
    .filter((x): x is NonNullable<typeof x> => x != null);
  const products = await Product.find({ _id: { $in: oids } })
    .select("costCents sku")
    .lean();
  const costById = new Map(
    products.map((p) => [String(p._id), p.costCents ?? 0])
  );

  let revenue = 0;
  let cogs = 0;
  for (const s of sales) {
    for (const i of s.items) {
      revenue += i.lineTotalCents;
      const cost = costById.get(i.productId) ?? 0;
      cogs += cost * i.qty;
    }
  }
  const grossProfit = revenue - cogs;
  res.json({
    from,
    to,
    revenueCents: revenue,
    cogsCents: cogs,
    grossProfitCents: grossProfit,
    note: "COGS uses product.costCents when set; otherwise 0",
  });
});

export default router;
