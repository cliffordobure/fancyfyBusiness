import { Router } from "express";
import { Role } from "../models/enums.js";
import { SaleStatus } from "../models/enums.js";
import { Sale } from "../models/index.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = Router();

/**
 * Placeholder for demand forecasting / ML service.
 * Wire your model or external API; returns heuristic from recent sales.
 */
router.get(
  "/forecast",
  authenticate,
  requireRole(Role.ADMIN, Role.MANAGER),
  async (req, res) => {
    const days = Math.min(90, Math.max(7, Number(req.query.days) || 30));
    const from = new Date();
    from.setDate(from.getDate() - days);

    const sales = await Sale.find({
      createdAt: { $gte: from },
      status: SaleStatus.COMPLETED,
    })
      .select("items")
      .lean();

    const byProduct = new Map<string, { name: string; units: number }>();
    for (const s of sales) {
      for (const i of s.items) {
        const cur = byProduct.get(i.productId) ?? {
          name: i.nameSnapshot,
          units: 0,
        };
        cur.units += i.qty;
        byProduct.set(i.productId, cur);
      }
    }

    const ranked = [...byProduct.entries()]
      .map(([productId, v]) => ({
        productId,
        name: v.name,
        unitsSold: v.units,
        dailyAvg: Math.round((v.units / days) * 100) / 100,
        heuristicNote:
          "Higher dailyAvg suggests higher restock priority (not ML).",
      }))
      .sort((a, b) => b.unitsSold - a.unitsSold)
      .slice(0, 25);

    res.json({
      windowDays: days,
      generatedAt: new Date().toISOString(),
      topSkus: ranked,
    });
  }
);

export default router;
