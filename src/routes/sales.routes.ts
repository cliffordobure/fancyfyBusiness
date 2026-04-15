import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { PaymentMethod, Role, SaleStatus } from "../models/enums.js";
import { Customer, Product, Sale } from "../models/index.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { config } from "../config.js";
import { nextReceiptNumber } from "../utils/receipt.js";
import { emitInventoryUpdated, emitSaleCreated } from "../lib/socket.js";
import { pid } from "../lib/params.js";
import { oid } from "../lib/objectId.js";
import { formatSaleLean, formatSaleLeans } from "../lib/saleFormat.js";

const router = Router();

router.use(authenticate);

const saleItemSchema = z.object({
  productId: z.string().min(1),
  qty: z.number().int().positive(),
  lineDiscountCents: z.number().int().nonnegative().optional(),
});

const createSaleSchema = z.object({
  items: z.array(saleItemSchema).min(1),
  customerId: z.string().min(1).optional(),
  paymentMethod: z.nativeEnum(PaymentMethod),
  discountCents: z.number().int().nonnegative().optional(),
  notes: z.string().optional(),
});

router.post("/", async (req, res) => {
  const parsed = createSaleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const cashierId = req.auth!.sub;
  const cashierOid = oid(cashierId);
  if (!cashierOid) {
    res.status(400).json({ error: "Invalid cashier" });
    return;
  }

  const { items, customerId, paymentMethod, discountCents, notes } =
    parsed.data;

  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    let subtotal = 0;
    const lineData: {
      productId: string;
      nameSnapshot: string;
      qty: number;
      unitPriceCents: number;
      lineDiscountCents: number;
      lineTotalCents: number;
    }[] = [];

    for (const line of items) {
      const productId = oid(line.productId);
      if (!productId) {
        throw new Error(`Invalid product id ${line.productId}`);
      }
      const product = await Product.findById(productId).session(session);
      if (!product || !product.isActive) {
        throw new Error(`Product ${line.productId} not available`);
      }
      if (product.stock < line.qty) {
        throw new Error(`Insufficient stock for ${product.sku}`);
      }
      const ld = line.lineDiscountCents ?? 0;
      const lineTotal = product.priceCents * line.qty - ld;
      if (lineTotal < 0) throw new Error("Invalid line discount");
      subtotal += lineTotal;
      lineData.push({
        productId: String(product._id),
        nameSnapshot: product.name,
        qty: line.qty,
        unitPriceCents: product.priceCents,
        lineDiscountCents: ld,
        lineTotalCents: lineTotal,
      });
    }

    const disc = discountCents ?? 0;
    const afterDisc = Math.max(0, subtotal - disc);
    const tax = Math.round((afterDisc * config.taxRatePercent) / 100);
    const total = afterDisc + tax;
    const receiptNumber = nextReceiptNumber();

    let custOid: mongoose.Types.ObjectId | null = null;
    if (customerId) {
      const c = oid(customerId);
      if (!c) throw new Error("Invalid customer id");
      custOid = c;
    }

    const [sale] = await Sale.create(
      [
        {
          receiptNumber,
          cashierId: cashierOid,
          customerId: custOid,
          subtotalCents: afterDisc,
          taxCents: tax,
          discountCents: disc,
          totalCents: total,
          paymentMethod,
          notes: notes ?? null,
          items: lineData,
          payments: [
            {
              method: paymentMethod,
              amountCents: total,
              status: "COMPLETED",
            },
          ],
        },
      ],
      { session }
    );

    for (const line of items) {
      const productId = oid(line.productId)!;
      await Product.findByIdAndUpdate(
        productId,
        { $inc: { stock: -line.qty } },
        { session }
      );
    }

    if (custOid) {
      const pts = Math.floor(total / 100);
      if (pts > 0) {
        await Customer.findByIdAndUpdate(
          custOid,
          { $inc: { loyaltyPoints: pts } },
          { session }
        );
      }
    }

    await session.commitTransaction();

    const populated = await Sale.findById(sale._id)
      .populate("cashierId", "firstName lastName email")
      .populate("customerId")
      .lean();

    emitSaleCreated({
      saleId: String(sale._id),
      receiptNumber: sale.receiptNumber,
      totalCents: sale.totalCents,
    });
    for (const item of lineData) {
      emitInventoryUpdated({
        type: "sale",
        productId: item.productId,
      });
    }

    res
      .status(201)
      .json(
        formatSaleLean(populated as unknown as Record<string, unknown>)
      );
  } catch (e) {
    await session.abortTransaction();
    const msg = e instanceof Error ? e.message : "Checkout failed";
    res.status(400).json({ error: msg });
  } finally {
    session.endSession();
  }
});

router.get("/", async (req, res) => {
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;
  const dateFilter: { $gte?: Date; $lte?: Date } = {};
  if (from) dateFilter.$gte = new Date(from);
  if (to) dateFilter.$lte = new Date(to);

  const isElevated =
    req.auth!.role === Role.ADMIN || req.auth!.role === Role.MANAGER;

  const filter: Record<string, unknown> = {};
  if (Object.keys(dateFilter).length) filter.createdAt = dateFilter;
  if (!isElevated) {
    const c = oid(req.auth!.sub);
    if (!c) {
      res.status(400).json({ error: "Invalid user" });
      return;
    }
    filter.cashierId = c;
  }

  const rows = await Sale.find(filter)
    .populate("cashierId", "firstName lastName email")
    .populate("customerId")
    .sort({ createdAt: -1 })
    .limit(isElevated ? 500 : 100)
    .lean();

  res.json(formatSaleLeans(rows as Record<string, unknown>[]));
});

router.get("/mine", async (req, res) => {
  const cid = oid(req.auth!.sub);
  if (!cid) {
    res.status(400).json({ error: "Invalid user" });
    return;
  }
  const rows = await Sale.find({ cashierId: cid })
    .populate("cashierId", "firstName lastName email")
    .populate("customerId")
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  res.json(formatSaleLeans(rows as Record<string, unknown>[]));
});

router.get("/:id", async (req, res) => {
  const sid = oid(pid(req.params.id));
  if (!sid) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const raw = (await Sale.findById(sid).lean()) as {
    cashierId?: unknown;
  } | null;
  if (!raw) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (
    req.auth!.role !== Role.ADMIN &&
    req.auth!.role !== Role.MANAGER &&
    String(raw.cashierId) !== req.auth!.sub
  ) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  const sale = await Sale.findById(sid)
    .populate("cashierId", "firstName lastName email")
    .populate("customerId")
    .lean();
  res.json(formatSaleLean(sale as unknown as Record<string, unknown>));
});

router.post(
  "/:id/refund",
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res) => {
    const sid = oid(pid(req.params.id));
    if (!sid) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const session = await mongoose.startSession();
    session.startTransaction();
    try {
      const s = await Sale.findById(sid).session(session);
      if (!s || s.status !== SaleStatus.COMPLETED) {
        throw new Error("Invalid sale");
      }
      for (const item of s.items) {
        const pidItem = oid(item.productId);
        if (pidItem) {
          await Product.findByIdAndUpdate(
            pidItem,
            { $inc: { stock: item.qty } },
            { session }
          );
        }
      }
      if (s.customerId) {
        const pts = Math.floor(s.totalCents / 100);
        if (pts > 0) {
          await Customer.findByIdAndUpdate(
            s.customerId,
            { $inc: { loyaltyPoints: -pts } },
            { session }
          );
        }
      }
      s.status = SaleStatus.REFUNDED;
      await s.save({ session });
      await session.commitTransaction();

      const updated = await Sale.findById(sid)
        .populate("cashierId", "firstName lastName email")
        .populate("customerId")
        .lean();

      emitInventoryUpdated({ type: "refund", saleId: String(sid) });
      res.json(
        formatSaleLean(updated as unknown as Record<string, unknown>)
      );
    } catch {
      await session.abortTransaction();
      res.status(400).json({ error: "Refund failed" });
    } finally {
      session.endSession();
    }
  }
);

export default router;
