import { Router } from "express";
import { z } from "zod";
import { Role } from "../models/enums.js";
import { NotificationLog } from "../models/index.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = Router();

const schema = z.object({
  channel: z.enum(["sms", "email", "push"]),
  to: z.string().min(3),
  body: z.string().min(1),
});

router.post(
  "/send",
  authenticate,
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    /** Stub: connect Africa's Talking, SendGrid, FCM, etc. */
    const log = await NotificationLog.create({
      channel: parsed.data.channel,
      target: parsed.data.to,
      body: parsed.data.body,
      status: "queued",
    });
    const j = log.toJSON() as { id: string };
    res.status(202).json({
      id: j.id,
      status: "queued",
      message:
        "Notification logged — integrate SMS/email provider in notifications.routes.ts",
    });
  }
);

export default router;
