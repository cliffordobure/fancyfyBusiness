import "dotenv/config";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { config } from "../src/config.js";
import { Role } from "../src/models/enums.js";
import { Category, Product, User } from "../src/models/index.js";

async function main(): Promise<void> {
  await mongoose.connect(config.mongoUri);

  const email = process.env.BOOTSTRAP_ADMIN_EMAIL ?? "admin@shelfpro.local";
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? "ChangeMe123!";

  const existing = await User.findOne({ email });
  if (existing) {
    console.log("Seed skipped: admin exists");
    await mongoose.disconnect();
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await User.create({
    email,
    passwordHash,
    firstName: "System",
    lastName: "Admin",
    role: Role.ADMIN,
  });

  const dairy = await Category.create({
    name: "Dairy",
    slug: "dairy",
    sortOrder: 1,
  });
  await Category.create({
    name: "Produce",
    slug: "produce",
    sortOrder: 2,
  });

  await Product.create({
    sku: "MLK-2L",
    name: "Whole milk 2L",
    unit: "btl",
    priceCents: 349,
    costCents: 220,
    stock: 40,
    lowStockAt: 10,
    categoryId: dairy._id,
  });

  console.log(`Seeded admin ${email} / ${password}`);
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
