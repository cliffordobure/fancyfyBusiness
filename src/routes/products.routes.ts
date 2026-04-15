import { Router } from "express";
import { z } from "zod";
import { Role } from "../models/enums.js";
import { Product } from "../models/index.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { emitInventoryUpdated } from "../lib/socket.js";
import { pid } from "../lib/params.js";
import { oid } from "../lib/objectId.js";
import { formatProductLean, formatProductLeans } from "../lib/productFormat.js";

const router = Router();

const productSchema = z.object({
  categoryId: z.string().min(1).nullable().optional(),
  sku: z.string().min(1),
  name: z.string().min(1),
  unit: z.string().default("ea"),
  barcode: z.string().nullable().optional(),
  priceCents: z.number().int().nonnegative(),
  costCents: z.number().int().nonnegative().nullable().optional(),
  stock: z.number().int().nonnegative().optional(),
  lowStockAt: z.number().int().nonnegative().optional(),
  isActive: z.boolean().optional(),
});

function buildProductData(
  input: z.infer<typeof productSchema>
): Record<string, unknown> {
  const data: Record<string, unknown> = {
    sku: input.sku,
    name: input.name,
    unit: input.unit,
    barcode: input.barcode ?? null,
    priceCents: input.priceCents,
    costCents: input.costCents ?? null,
    stock: input.stock ?? 0,
    lowStockAt: input.lowStockAt ?? 0,
    isActive: input.isActive ?? true,
  };
  if (input.categoryId === null || input.categoryId === undefined) {
    data.categoryId = null;
  } else {
    const c = oid(input.categoryId);
    data.categoryId = c;
  }
  return data;
}

router.get("/", authenticate, async (req, res) => {
  const q = req.query.q as string | undefined;
  const filter: Record<string, unknown> = {};
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ name: rx }, { sku: rx }, { barcode: rx }];
  }
  const rows = await Product.find(filter)
    .populate("categoryId")
    .sort({ name: 1 })
    .lean();
  res.json(formatProductLeans(rows as Record<string, unknown>[]));
});

const importSchema = z.object({
  items: z.array(productSchema),
});

router.post(
  "/import",
  authenticate,
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res) => {
    const parsed = importSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    const results = { created: 0, updated: 0, errors: [] as string[] };
    for (const item of parsed.data.items) {
      try {
        const data = buildProductData(item);
        const existing = await Product.findOne({ sku: item.sku });
        if (existing) {
          await Product.updateOne({ sku: item.sku }, { $set: data });
          results.updated++;
        } else {
          await Product.create(data);
          results.created++;
        }
      } catch (e) {
        results.errors.push(`${item.sku}: ${String(e)}`);
      }
    }
    emitInventoryUpdated({ type: "bulk_import" });
    res.json(results);
  }
);

router.get("/:id", authenticate, async (req, res) => {
  const id = oid(pid(req.params.id));
  if (!id) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const p = await Product.findById(id).populate("categoryId").lean();
  if (!p) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(formatProductLean(p as Record<string, unknown>));
});

router.post(
  "/",
  authenticate,
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res) => {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    try {
      const p = await Product.create(buildProductData(parsed.data));
      emitInventoryUpdated({ type: "product", productId: String(p._id) });
      const doc = await Product.findById(p._id).populate("categoryId").lean();
      res
        .status(201)
        .json(formatProductLean(doc as Record<string, unknown>));
    } catch {
      res.status(409).json({ error: "SKU must be unique" });
    }
  }
);

router.put(
  "/:id",
  authenticate,
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res) => {
    const parsed = productSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    const id = oid(pid(req.params.id));
    if (!id) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const raw = parsed.data;
    const data: Record<string, unknown> = {};
    if (raw.sku !== undefined) data.sku = raw.sku;
    if (raw.name !== undefined) data.name = raw.name;
    if (raw.unit !== undefined) data.unit = raw.unit;
    if (raw.barcode !== undefined) data.barcode = raw.barcode;
    if (raw.priceCents !== undefined) data.priceCents = raw.priceCents;
    if (raw.costCents !== undefined) data.costCents = raw.costCents;
    if (raw.stock !== undefined) data.stock = raw.stock;
    if (raw.lowStockAt !== undefined) data.lowStockAt = raw.lowStockAt;
    if (raw.isActive !== undefined) data.isActive = raw.isActive;
    if (raw.categoryId !== undefined) {
      if (raw.categoryId === null) data.categoryId = null;
      else {
        const c = oid(raw.categoryId);
        if (!c) {
          res.status(400).json({ error: "Invalid category id" });
          return;
        }
        data.categoryId = c;
      }
    }
    try {
      const p = await Product.findByIdAndUpdate(id, { $set: data }, {
        new: true,
      }).populate("categoryId");
      if (!p) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      emitInventoryUpdated({ type: "product", productId: String(p._id) });
      res.json(formatProductLean(p.toObject() as Record<string, unknown>));
    } catch {
      res.status(404).json({ error: "Not found" });
    }
  }
);

router.delete(
  "/:id",
  authenticate,
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res) => {
    const rid = oid(pid(req.params.id));
    if (!rid) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const p = await Product.findByIdAndDelete(rid);
    if (!p) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    emitInventoryUpdated({ type: "product_deleted", productId: String(rid) });
    res.status(204).send();
  }
);

export default router;
