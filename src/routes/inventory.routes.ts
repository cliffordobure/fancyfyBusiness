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

router.use(authenticate);

router.get("/", async (_req, res) => {
  const rows = await Product.find({ isActive: true })
    .populate("categoryId")
    .sort({ name: 1 })
    .lean();
  res.json(formatProductLeans(rows as Record<string, unknown>[]));
});

router.get("/low-stock", async (_req, res) => {
  const all = await Product.find({ isActive: true })
    .populate("categoryId")
    .lean();
  const low = all.filter((p) => p.stock <= p.lowStockAt);
  res.json(formatProductLeans(low as Record<string, unknown>[]));
});

router.get("/:productId", async (req, res) => {
  const id = oid(pid(req.params.productId));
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

const adjustSchema = z.object({
  quantityOnHand: z.number().int().nonnegative(),
  lowStockAt: z.number().int().nonnegative().optional(),
});

router.put(
  "/:productId",
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res) => {
    const parsed = adjustSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    const id = oid(pid(req.params.productId));
    if (!id) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const update: Record<string, unknown> = {
      stock: parsed.data.quantityOnHand,
    };
    if (parsed.data.lowStockAt !== undefined) {
      update.lowStockAt = parsed.data.lowStockAt;
    }
    const p = await Product.findByIdAndUpdate(id, { $set: update }, {
      new: true,
    }).populate("categoryId");
    if (!p) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    emitInventoryUpdated({
      type: "stock",
      productId: String(p._id),
      stock: p.stock,
    });
    res.json(formatProductLean(p.toObject() as Record<string, unknown>));
  }
);

export default router;
