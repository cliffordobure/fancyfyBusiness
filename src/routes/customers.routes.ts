import { Router } from "express";
import { z } from "zod";
import { Role } from "../models/enums.js";
import { Customer } from "../models/index.js";
import { pid } from "../lib/params.js";
import { oid } from "../lib/objectId.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = Router();

router.use(authenticate);

const body = z.object({
  name: z.string().min(1),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  loyaltyPoints: z.number().int().nonnegative().optional(),
});

router.get("/", async (_req, res) => {
  const rows = await Customer.find().sort({ name: 1 }).lean();
  const out = rows.map((r) => {
    const o = { ...r, id: String(r._id) };
    delete (o as { _id?: unknown })._id;
    return o;
  });
  res.json(out);
});

router.post(
  "/",
  requireRole(Role.ADMIN, Role.MANAGER, Role.CASHIER),
  async (req, res) => {
    const parsed = body.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    try {
      const c = await Customer.create(parsed.data);
      res.status(201).json(c.toJSON());
    } catch {
      res.status(409).json({ error: "Phone must be unique" });
    }
  }
);

router.get("/:id", async (req, res) => {
  const id = oid(pid(req.params.id));
  if (!id) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const c = await Customer.findById(id);
  if (!c) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(c.toJSON());
});

router.put(
  "/:id",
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
    try {
      const c = await Customer.findByIdAndUpdate(id, parsed.data, {
        new: true,
      });
      if (!c) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      res.json(c.toJSON());
    } catch {
      res.status(409).json({ error: "Update failed" });
    }
  }
);

router.delete(
  "/:id",
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res) => {
    const id = oid(pid(req.params.id));
    if (!id) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const r = await Customer.findByIdAndDelete(id);
    if (!r) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.status(204).send();
  }
);

export default router;
