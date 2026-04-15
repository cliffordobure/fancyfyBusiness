import "dotenv/config";

export const config = {
  port: Number(process.env.PORT) || 4000,
  jwtSecret: process.env.JWT_SECRET ?? "dev-only-change-me",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
  taxRatePercent: Number(process.env.TAX_RATE_PERCENT) || 8,
  redisUrl: process.env.REDIS_URL || "",
  /** MongoDB connection string (e.g. mongodb://127.0.0.1:27017/supermarket_pos) */
  mongoUri:
    process.env.MONGODB_URI ||
    process.env.DATABASE_URL ||
    "mongodb://127.0.0.1:27017/supermarket_pos",
};
