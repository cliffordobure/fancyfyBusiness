import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Role } from "../models/enums.js";
import { User } from "../models/index.js";
import { authenticate } from "../middleware/auth.js";
import { signToken } from "../utils/token.js";

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  role: z.nativeEnum(Role).optional(),
});

router.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const { email, password } = parsed.data;
  const user = await User.findOne({ email });
  if (!user || !user.isActive) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  const token = signToken(String(user._id), user.role as Role);
  const u = user.toJSON() as { id: string };
  res.json({
    accessToken: token,
    tokenType: "Bearer",
    expiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
    user: {
      id: u.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
    },
  });
});

/** Register: allowed only when no users exist, or authenticated ADMIN. */
router.post("/register", async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const count = await User.countDocuments();
  const authHeader = req.headers.authorization;
  let allow = count === 0;

  if (!allow && authHeader?.startsWith("Bearer ")) {
    try {
      const jwt = await import("jsonwebtoken");
      const { config } = await import("../config.js");
      const payload = jwt.default.verify(
        authHeader.slice(7),
        config.jwtSecret
      ) as { sub: string; role: Role };
      const admin = await User.findById(payload.sub);
      allow = admin?.role === Role.ADMIN;
      if (
        allow &&
        parsed.data.role &&
        parsed.data.role !== Role.CASHIER &&
        admin?.role !== Role.ADMIN
      ) {
        allow = false;
      }
    } catch {
      allow = false;
    }
  }

  if (!allow) {
    res.status(403).json({
      error:
        "Registration requires empty database (bootstrap) or ADMIN bearer token",
    });
    return;
  }

  const role =
    count === 0 ? Role.ADMIN : (parsed.data.role ?? Role.CASHIER);
  if (count > 0 && role === Role.ADMIN && !authHeader) {
    res.status(403).json({ error: "Cannot self-promote to ADMIN" });
    return;
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  try {
    const user = await User.create({
      email: parsed.data.email,
      passwordHash,
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      role,
    });
    const u = user.toJSON() as { id: string };
    const token = signToken(u.id, user.role as Role);
    res.status(201).json({
      accessToken: token,
      user: {
        id: u.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
      },
    });
  } catch {
    res.status(409).json({ error: "Email already registered" });
  }
});

router.post("/logout", authenticate, (_req, res) => {
  res.json({
    ok: true,
    message: "Discard token on client; optional Redis blocklist later",
  });
});

router.get("/me", authenticate, async (req, res) => {
  const user = await User.findById(req.auth!.sub).select(
    "email firstName lastName role isActive createdAt"
  );
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  const u = user.toJSON() as Record<string, unknown>;
  res.json(u);
});

export default router;
