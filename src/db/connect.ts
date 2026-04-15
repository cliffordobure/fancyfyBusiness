import mongoose from "mongoose";
import { config } from "../config.js";

export async function connectMongo(): Promise<void> {
  const uri = config.mongoUri;
  if (!uri) {
    throw new Error("MONGODB_URI (or DATABASE_URL) is not set");
  }
  mongoose.set("strictQuery", true);
  await mongoose.connect(uri);
}

export async function disconnectMongo(): Promise<void> {
  await mongoose.disconnect();
}
