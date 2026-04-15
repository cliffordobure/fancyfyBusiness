import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";

import authRoutes from "./routes/auth.routes.js";
import usersRoutes from "./routes/users.routes.js";
import categoriesRoutes from "./routes/categories.routes.js";
import productsRoutes from "./routes/products.routes.js";
import inventoryRoutes from "./routes/inventory.routes.js";
import salesRoutes from "./routes/sales.routes.js";
import paymentsRoutes from "./routes/payments.routes.js";
import customersRoutes from "./routes/customers.routes.js";
import reportsRoutes from "./routes/reports.routes.js";
import notificationsRoutes from "./routes/notifications.routes.js";
import syncRoutes from "./routes/sync.routes.js";
import aiRoutes from "./routes/ai.routes.js";

export function createApp() {
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: true, credentials: true }));
  app.use(morgan("dev"));
  app.use(express.json({ limit: "4mb" }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "supermarket-pos-api" });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/users", usersRoutes);
  app.use("/api/categories", categoriesRoutes);
  app.use("/api/products", productsRoutes);
  app.use("/api/inventory", inventoryRoutes);
  app.use("/api/sales", salesRoutes);
  app.use("/api/payments", paymentsRoutes);
  app.use("/api/customers", customersRoutes);
  app.use("/api/reports", reportsRoutes);
  app.use("/api/notifications", notificationsRoutes);
  app.use("/api/sync", syncRoutes);
  app.use("/api/ai", aiRoutes);

  return app;
}
