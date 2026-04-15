import { Router } from "express";
import { z } from "zod";
import { Role } from "../models/enums.js";
import { Category } from "../models/index.js";
import { pid } from "../lib/params.js";
import { oid } from "../lib/objectId.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = Router();

const body = z.object({
  name: z.string().min(1),
  slug: z.string().min(1).regex(/^[a-z0-9-]+$/),
  sortOrder: z.number().int().optional(),
});

router.get("/", authenticate, async (_req, res) => {
  const rows = await Category.find().sort({ sortOrder: 1 }).lean();
  const out = rows.map((r) => {
    const o = { ...r, id: String(r._id) };
    delete (o as { _id?: unknown })._id;
    return o;
  });
  res.json(out);
});

router.post(
  "/",
  authenticate,
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res) => {
    const parsed = body.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    try {
      const c = await Category.create(parsed.data);
      res.status(201).json(c.toJSON());
    } catch {
      res.status(409).json({ error: "Slug already exists" });
    }
  }
);

router.put(
  "/:id",
  authenticate,
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res) => {
    const parsed = body.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    const id = oid(pid(req.params.id));
    if (!id) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const c = await Category.findByIdAndUpdate(id, parsed.data, {
      new: true,
    });
    if (!c) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json(c.toJSON());
  }
);

router.delete(
  "/:id",
  authenticate,
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res) => {
    const id = oid(pid(req.params.id));
    if (!id) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const r = await Category.findByIdAndDelete(id);
    if (!r) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.status(204).send();
  }
);

export default router;
