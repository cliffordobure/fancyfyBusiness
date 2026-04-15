import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Role } from "../models/enums.js";
import { User } from "../models/index.js";
import { pid } from "../lib/params.js";
import { oid } from "../lib/objectId.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = Router();

router.use(authenticate);
router.use(requireRole(Role.ADMIN));

const createSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  role: z.nativeEnum(Role),
});

const updateSchema = z.object({
  email: z.string().email().optional(),
  password: z.string().min(8).optional(),
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  role: z.nativeEnum(Role).optional(),
  isActive: z.boolean().optional(),
});

router.get("/", async (_req, res) => {
  const users = await User.find()
    .sort({ createdAt: -1 })
    .select(
      "email firstName lastName role isActive createdAt updatedAt"
    )
    .lean();
  const out = users.map((u) => {
    const { _id, ...rest } = u;
    return { id: String(_id), ...rest };
  });
  res.json(out);
});

router.post("/", async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  try {
    const user = await User.create({
      email: parsed.data.email,
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      role: parsed.data.role,
      passwordHash,
    });
    const u = user.toJSON() as Record<string, unknown>;
    res.status(201).json({
      id: u.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
    });
  } catch {
    res.status(409).json({ error: "Email taken" });
  }
});

router.get("/:id", async (req, res) => {
  const id = oid(pid(req.params.id));
  if (!id) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const user = await User.findById(id).select(
    "email firstName lastName role isActive createdAt updatedAt"
  );
  if (!user) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(user.toJSON());
});

router.put("/:id", async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const id = oid(pid(req.params.id));
  if (!id) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const data = { ...parsed.data };
  let passwordHash: string | undefined;
  if (data.password) {
    passwordHash = await bcrypt.hash(data.password, 12);
  }
  delete (data as { password?: string }).password;
  const update = {
    ...data,
    ...(passwordHash ? { passwordHash } : {}),
  };
  const user = await User.findByIdAndUpdate(id, update, {
    new: true,
  }).select("email firstName lastName role isActive updatedAt");
  if (!user) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(user.toJSON());
});

router.delete("/:id", async (req, res) => {
  if (pid(req.params.id) === req.auth!.sub) {
    res.status(400).json({ error: "Cannot delete self" });
    return;
  }
  const id = oid(pid(req.params.id));
  if (!id) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const r = await User.findByIdAndDelete(id);
  if (!r) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(204).send();
});

export default router;
