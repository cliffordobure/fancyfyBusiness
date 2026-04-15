import jwt from "jsonwebtoken";
import { config } from "../config.js";
import type { Role } from "../models/enums.js";
import type { AuthPayload } from "../middleware/auth.js";

export function signToken(userId: string, role: Role): string {
  const payload: AuthPayload = { sub: userId, role };
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  } as jwt.SignOptions);
}
