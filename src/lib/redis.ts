import { createRequire } from "node:module";
import { config } from "../config.js";

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const IoRedis = require("ioredis");

/** Minimal surface used by this app (avoids broken ESM constructor typings for ioredis). */
type RedisLike = {
  publish(channel: string, message: string): Promise<number>;
  ping(): Promise<string>;
  on(event: string, fn: (e: Error) => void): void;
};

let client: RedisLike | null = null;

export function getRedis(): RedisLike | null {
  if (!config.redisUrl) return null;
  if (!client) {
    client = new IoRedis(config.redisUrl, {
      maxRetriesPerRequest: null,
    }) as RedisLike;
    client.on("error", (e: Error) => console.error("[redis]", e.message));
  }
  return client;
}

export async function publish(channel: string, message: string): Promise<void> {
  const r = getRedis();
  if (r) await r.publish(channel, message);
}
