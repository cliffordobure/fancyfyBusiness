import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Role } from "../models/enums.js";
import { PaymentMethod } from "../models/enums.js";
import {
  Category,
  Product,
  Sale,
  SyncCursor,
} from "../models/index.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { emitInventoryUpdated, emitSaleCreated } from "../lib/socket.js";
import { nextReceiptNumber } from "../utils/receipt.js";
import { config } from "../config.js";
import { oid } from "../lib/objectId.js";
import { formatProductLeans } from "../lib/productFormat.js";
import { formatSaleLeans } from "../lib/saleFormat.js";

const router = Router();

router.use(authenticate);
router.use(requireRole(Role.ADMIN, Role.MANAGER, Role.CASHIER));

const opSchema = z.object({
  entity: z.enum([
    "product",
    "category",
    "customer",
    "sale",
    "sale_item",
    "inventory",
  ]),
  op: z.enum(["create", "update", "delete", "upsert"]),
  entityId: z.string().min(1).optional(),
  payload: z.record(z.unknown()),
  clientTs: z.number().int().optional(),
});

const uploadSchema = z.object({
  deviceId: z.string().min(1),
  operations: z.array(opSchema).max(500),
});

/**
 * Offline POS uploads batched mutations. Server applies in order (best-effort).
 * For production: add vector clocks / per-device conflict rules.
 */
router.post("/upload", async (req, res) => {
  const parsed = uploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const applied: string[] = [];
  const errors: { op: unknown; error: string }[] = [];

  for (const op of parsed.data.operations) {
    try {
      switch (op.entity) {
        case "product": {
          const p = op.payload as Record<string, unknown>;
          if (op.op === "delete" && op.entityId) {
            const id = oid(op.entityId);
            if (id) await Product.findByIdAndDelete(id);
          } else if (op.op === "create" || op.op === "upsert") {
            const sku = String(p.sku ?? "");
            const row: Record<string, unknown> = {
              sku,
              name: String(p.name ?? "Item"),
              unit: String(p.unit ?? "ea"),
              barcode: p.barcode != null ? String(p.barcode) : null,
              priceCents: Number(p.priceCents ?? 0),
              costCents: p.costCents != null ? Number(p.costCents) : null,
              stock: Number(p.stock ?? 0),
              lowStockAt: Number(p.lowStockAt ?? 0),
            };
            if (p.categoryId != null && String(p.categoryId)) {
              const c = oid(String(p.categoryId));
              row.categoryId = c;
            } else {
              row.categoryId = null;
            }
            let customId: mongoose.Types.ObjectId | undefined;
            if (op.entityId) {
              const o = oid(op.entityId);
              if (o) customId = o;
            } else if (typeof p.id === "string") {
              const o = oid(p.id);
              if (o) customId = o;
            }
            const existing = await Product.findOne({ sku });
            if (existing) {
              await Product.updateOne({ _id: existing._id }, { $set: row });
            } else {
              const doc: Record<string, unknown> = { ...row };
              if (customId) doc._id = customId;
              await Product.create(doc);
            }
          }
          emitInventoryUpdated({ type: "sync", entity: "product" });
          break;
        }
        case "inventory": {
          const productId = String(op.payload.productId ?? op.entityId);
          const pid = oid(productId);
          const qty = Number(op.payload.quantityOnHand ?? op.payload.stock);
          if (pid) {
            await Product.findByIdAndUpdate(pid, { $set: { stock: qty } });
          }
          emitInventoryUpdated({ type: "sync", productId });
          break;
        }
        case "sale": {
          const items = op.payload.items as
            | {
                productId: string;
                qty: number;
                unitPriceCents: number;
                nameSnapshot: string;
              }[]
            | undefined;
          if (!items?.length) break;
          const cashierIdStr = String(
            op.payload.cashierId ?? req.auth!.sub
          );
          const cashierOid = oid(cashierIdStr);
          if (!cashierOid) break;

          const session = await mongoose.startSession();
          session.startTransaction();
          try {
            let subtotal = 0;
            for (const li of items) {
              subtotal += li.unitPriceCents * li.qty;
            }
            const tax = Math.round(
              (subtotal * config.taxRatePercent) / 100
            );
            const total = subtotal + tax;
            const pm =
              (op.payload.paymentMethod as PaymentMethod) ??
              PaymentMethod.CASH;

            let customerOid: mongoose.Types.ObjectId | null = null;
            if (op.payload.customerId) {
              const c = oid(String(op.payload.customerId));
              if (c) customerOid = c;
            }

            const lineDocs = items.map((li) => ({
              productId: li.productId,
              nameSnapshot: li.nameSnapshot,
              qty: li.qty,
              unitPriceCents: li.unitPriceCents,
              lineDiscountCents: 0,
              lineTotalCents: li.unitPriceCents * li.qty,
            }));

            const [saleDoc] = await Sale.create(
              [
                {
                  receiptNumber: nextReceiptNumber(),
                  cashierId: cashierOid,
                  customerId: customerOid,
                  subtotalCents: subtotal,
                  taxCents: tax,
                  discountCents: 0,
                  totalCents: total,
                  paymentMethod: pm,
                  items: lineDocs,
                  payments: [
                    {
                      method: pm,
                      amountCents: total,
                      status: "COMPLETED",
                    },
                  ],
                },
              ],
              { session }
            );

            for (const li of items) {
              const poid = oid(li.productId);
              if (poid) {
                await Product.findByIdAndUpdate(
                  poid,
                  { $inc: { stock: -li.qty } },
                  { session }
                );
              }
            }
            await session.commitTransaction();
            emitSaleCreated({ saleId: String(saleDoc._id), fromSync: true });
          } catch (e) {
            await session.abortTransaction();
            throw e;
          } finally {
            session.endSession();
          }
          break;
        }
        default:
          applied.push(`skipped:${op.entity}`);
          continue;
      }
      applied.push(`${op.entity}:${op.op}`);
    } catch (e) {
      errors.push({ op, error: e instanceof Error ? e.message : String(e) });
    }
  }

  await SyncCursor.findOneAndUpdate(
    { _id: "default" },
    { $set: { updatedAt: new Date() } },
    { upsert: true }
  );

  res.json({
    deviceId: parsed.data.deviceId,
    applied: applied.length,
    appliedIds: applied,
    errors,
  });
});

router.get("/download", async (req, res) => {
  const since = req.query.since
    ? new Date(String(req.query.since))
    : new Date(0);

  const [products, sales, categories] = await Promise.all([
    Product.find({ updatedAt: { $gt: since } })
      .populate("categoryId")
      .lean(),
    Sale.find({ updatedAt: { $gt: since } })
      .populate("cashierId", "firstName lastName email")
      .populate("customerId")
      .limit(200)
      .lean(),
    Category.find({ updatedAt: { $gt: since } }).lean(),
  ]);

  const catOut = categories.map((c) => {
    const { _id, ...rest } = c;
    return { id: String(_id), ...rest };
  });

  res.json({
    since: since.toISOString(),
    serverTime: new Date().toISOString(),
    categories: catOut,
    products: formatProductLeans(products as Record<string, unknown>[]),
    sales: formatSaleLeans(sales as Record<string, unknown>[]),
  });
});

export default router;
