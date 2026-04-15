import mongoose from "mongoose";

export function oid(s: string): mongoose.Types.ObjectId | null {
  if (!mongoose.Types.ObjectId.isValid(s)) return null;
  return new mongoose.Types.ObjectId(s);
}

export function oidOrThrow(s: string): mongoose.Types.ObjectId {
  const o = oid(s);
  if (!o) throw new Error("Invalid id");
  return o;
}
