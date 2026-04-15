import type { Server as HttpServer } from "node:http";
import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import { config } from "../config.js";
import type { Role } from "../models/enums.js";

export type SocketAuth = { userId: string; role: Role };

let io: Server | null = null;

export function initSocket(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: { origin: true, credentials: true },
  });

  io.use((socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ??
        String(socket.handshake.headers.authorization ?? "").replace(
          /^Bearer\s+/i,
          ""
        );
      if (!token) {
        next(new Error("Unauthorized"));
        return;
      }
      const decoded = jwt.verify(token, config.jwtSecret) as SocketAuth & {
        sub: string;
      };
      socket.data.userId = decoded.sub;
      socket.data.role = decoded.role;
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    socket.join("store");
    socket.emit("connected", { ok: true });
  });

  return io;
}

export function getIo(): Server | null {
  return io;
}

export function emitSaleCreated(payload: unknown): void {
  io?.to("store").emit("sale:created", payload);
}

export function emitInventoryUpdated(payload: unknown): void {
  io?.to("store").emit("inventory:updated", payload);
}
