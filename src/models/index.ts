import mongoose, { Schema } from "mongoose";

const jsonTransform = (_doc: unknown, ret: Record<string, unknown>) => {
  if (ret._id != null) {
    ret.id = String(ret._id);
    delete ret._id;
  }
  delete ret.__v;
  return ret;
};

const UserSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, index: true },
    passwordHash: { type: String, required: true },
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    role: {
      type: String,
      enum: ["ADMIN", "MANAGER", "CASHIER"],
      default: "CASHIER",
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, toJSON: { virtuals: true, transform: jsonTransform } }
);

const CategorySchema = new Schema(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true, unique: true, index: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true, toJSON: { virtuals: true, transform: jsonTransform } }
);

const ProductSchema = new Schema(
  {
    categoryId: { type: Schema.Types.ObjectId, ref: "Category", default: null },
    sku: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    unit: { type: String, default: "ea" },
    barcode: { type: String, default: null },
    priceCents: { type: Number, required: true },
    costCents: { type: Number, default: null },
    stock: { type: Number, default: 0 },
    lowStockAt: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, toJSON: { virtuals: true, transform: jsonTransform } }
);

const CustomerSchema = new Schema(
  {
    phone: { type: String, default: null, sparse: true, unique: true },
    email: { type: String, default: null },
    name: { type: String, required: true },
    loyaltyPoints: { type: Number, default: 0 },
  },
  { timestamps: true, toJSON: { virtuals: true, transform: jsonTransform } }
);

const SaleItemSub = new Schema(
  {
    productId: { type: String, required: true },
    nameSnapshot: { type: String, required: true },
    qty: { type: Number, required: true },
    unitPriceCents: { type: Number, required: true },
    lineDiscountCents: { type: Number, default: 0 },
    lineTotalCents: { type: Number, required: true },
  },
  { _id: true, toJSON: { transform: jsonTransform } }
);

const PaymentSub = new Schema(
  {
    method: {
      type: String,
      enum: ["CASH", "CARD", "MIXED", "MPESA"],
      required: true,
    },
    amountCents: { type: Number, required: true },
    status: {
      type: String,
      enum: ["PENDING", "COMPLETED", "FAILED"],
      default: "COMPLETED",
    },
    mpesaPhone: { type: String, default: null },
    mpesaReceipt: { type: String, default: null },
    cardLast4: { type: String, default: null },
    metadata: { type: String, default: null },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: true, toJSON: { transform: jsonTransform } }
);

const SaleSchema = new Schema(
  {
    receiptNumber: { type: String, required: true, unique: true, index: true },
    cashierId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      default: null,
    },
    subtotalCents: { type: Number, required: true },
    taxCents: { type: Number, required: true },
    discountCents: { type: Number, default: 0 },
    totalCents: { type: Number, required: true },
    paymentMethod: {
      type: String,
      enum: ["CASH", "CARD", "MIXED", "MPESA"],
      required: true,
    },
    status: {
      type: String,
      enum: ["COMPLETED", "REFUNDED", "VOID"],
      default: "COMPLETED",
    },
    notes: { type: String, default: null },
    items: { type: [SaleItemSub], default: [] },
    payments: { type: [PaymentSub], default: [] },
  },
  { timestamps: true, toJSON: { virtuals: true, transform: jsonTransform } }
);

const NotificationLogSchema = new Schema(
  {
    channel: { type: String, required: true },
    target: { type: String, required: true },
    body: { type: String, required: true },
    status: { type: String, default: "queued" },
  },
  { timestamps: true, toJSON: { virtuals: true, transform: jsonTransform } }
);

const SyncCursorSchema = new Schema(
  {
    _id: { type: String, default: "default" },
    updatedAt: { type: Date, default: () => new Date() },
  },
  { toJSON: { virtuals: true, transform: jsonTransform } }
);

export const User = mongoose.models.User ?? mongoose.model("User", UserSchema);
export const Category =
  mongoose.models.Category ?? mongoose.model("Category", CategorySchema);
export const Product =
  mongoose.models.Product ?? mongoose.model("Product", ProductSchema);
export const Customer =
  mongoose.models.Customer ?? mongoose.model("Customer", CustomerSchema);
export const Sale = mongoose.models.Sale ?? mongoose.model("Sale", SaleSchema);
export const NotificationLog =
  mongoose.models.NotificationLog ??
  mongoose.model("NotificationLog", NotificationLogSchema);
export const SyncCursor =
  mongoose.models.SyncCursor ?? mongoose.model("SyncCursor", SyncCursorSchema);
