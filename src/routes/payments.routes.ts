import { Router } from "express";
import { z } from "zod";
import { PaymentMethod, PaymentRecordStatus } from "../models/enums.js";
import { Role } from "../models/enums.js";
import { Sale } from "../models/index.js";
import { pid } from "../lib/params.js";
import { oid } from "../lib/objectId.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();

router.use(authenticate);

const basePayment = z.object({
  saleId: z.string().min(1),
  amountCents: z.number().int().positive(),
});

router.post("/mpesa", async (req, res) => {
  const schema = basePayment.extend({
    phone: z.string().min(9),
    metadata: z.record(z.unknown()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const saleOid = oid(parsed.data.saleId);
  if (!saleOid) {
    res.status(400).json({ error: "Invalid sale id" });
    return;
  }
  const sale = await Sale.findById(saleOid);
  if (!sale) {
    res.status(404).json({ error: "Sale not found" });
    return;
  }

  /** Stub: replace with Daraja / provider STK push */
  const mpesaReceipt = `MPESA-${Date.now()}`;
  const sub = {
    method: PaymentMethod.MPESA,
    amountCents: parsed.data.amountCents,
    status: PaymentRecordStatus.COMPLETED,
    mpesaPhone: parsed.data.phone,
    mpesaReceipt,
    metadata: parsed.data.metadata
      ? JSON.stringify(parsed.data.metadata)
      : null,
  };
  sale.payments.push(sub as (typeof sale.payments)[0]);
  await sale.save();
  const last = sale.payments[sale.payments.length - 1];
  const payDoc =
    typeof (last as { toJSON?: () => Record<string, unknown> }).toJSON ===
    "function"
      ? (last as { toJSON: () => Record<string, unknown> }).toJSON()
      : (last as Record<string, unknown>);

  res.status(201).json({
    ...payDoc,
    saleId: String(sale._id),
    _stub: true,
    message:
      "M-Pesa STK simulation — wire Daraja here; see WEB_APP_API.md",
  });
});

router.post("/cash", async (req, res) => {
  const parsed = basePayment.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const saleOid = oid(parsed.data.saleId);
  if (!saleOid) {
    res.status(400).json({ error: "Invalid sale id" });
    return;
  }
  const sale = await Sale.findById(saleOid);
  if (!sale) {
    res.status(404).json({ error: "Sale not found" });
    return;
  }
  sale.payments.push({
    method: PaymentMethod.CASH,
    amountCents: parsed.data.amountCents,
    status: PaymentRecordStatus.COMPLETED,
  });
  await sale.save();
  const last = sale.payments[sale.payments.length - 1];
  const payDoc =
    typeof (last as { toJSON?: () => Record<string, unknown> }).toJSON ===
    "function"
      ? (last as { toJSON: () => Record<string, unknown> }).toJSON()
      : (last as Record<string, unknown>);
  res.status(201).json(payDoc);
});

router.post("/card", async (req, res) => {
  const schema = basePayment.extend({
    cardLast4: z.string().length(4).optional(),
    metadata: z.record(z.unknown()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const saleOid = oid(parsed.data.saleId);
  if (!saleOid) {
    res.status(400).json({ error: "Invalid sale id" });
    return;
  }
  const sale = await Sale.findById(saleOid);
  if (!sale) {
    res.status(404).json({ error: "Sale not found" });
    return;
  }
  sale.payments.push({
    method: PaymentMethod.CARD,
    amountCents: parsed.data.amountCents,
    status: PaymentRecordStatus.COMPLETED,
    cardLast4: parsed.data.cardLast4,
    metadata: parsed.data.metadata
      ? JSON.stringify(parsed.data.metadata)
      : null,
  });
  await sale.save();
  const last = sale.payments[sale.payments.length - 1];
  const payDoc =
    typeof (last as { toJSON?: () => Record<string, unknown> }).toJSON ===
    "function"
      ? (last as { toJSON: () => Record<string, unknown> }).toJSON()
      : (last as Record<string, unknown>);
  res.status(201).json(payDoc);
});

router.get("/:id", async (req, res) => {
  const payId = oid(pid(req.params.id));
  if (!payId) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const sale = (await Sale.findOne({ "payments._id": payId }).lean()) as {
    _id: unknown;
    cashierId: unknown;
    payments: Array<Record<string, unknown> & { _id?: unknown }>;
  } | null;
  if (!sale) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const payment = sale.payments.find(
    (p: Record<string, unknown> & { _id?: unknown }) =>
      String(p._id) === String(payId)
  ) as Record<string, unknown> | undefined;
  if (!payment) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (
    req.auth!.role !== Role.ADMIN &&
    req.auth!.role !== Role.MANAGER &&
    String(sale.cashierId) !== req.auth!.sub
  ) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  const { _id: sale_id, ...saleRest } = sale;
  res.json({
    ...payment,
    id: payment._id,
    saleId: String(sale_id),
    sale: { id: String(sale_id), ...saleRest },
  });
});

export default router;
