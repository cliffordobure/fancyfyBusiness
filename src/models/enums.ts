/** String enums — same labels as former Prisma schema. */
export enum Role {
  ADMIN = "ADMIN",
  MANAGER = "MANAGER",
  CASHIER = "CASHIER",
}

export enum PaymentMethod {
  CASH = "CASH",
  CARD = "CARD",
  MIXED = "MIXED",
  MPESA = "MPESA",
}

export enum SaleStatus {
  COMPLETED = "COMPLETED",
  REFUNDED = "REFUNDED",
  VOID = "VOID",
}

export enum PaymentRecordStatus {
  PENDING = "PENDING",
  COMPLETED = "COMPLETED",
  FAILED = "FAILED",
}
