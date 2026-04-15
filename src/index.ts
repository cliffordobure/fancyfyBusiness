import { createServer } from "node:http";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { connectMongo } from "./db/connect.js";
import { initSocket } from "./lib/socket.js";
import { getRedis } from "./lib/redis.js";

async function main(): Promise<void> {
  try {
    await connectMongo();
    console.log("[mongo] connected");
  } catch (e) {
    console.error("[mongo] connection failed", e);
    process.exit(1);
  }

  const app = createApp();
  const httpServer = createServer(app);

  initSocket(httpServer);

  const redis = getRedis();
  if (redis) {
    redis
      .ping()
      .then(() => console.log("[redis] connected"))
      .catch(() => console.warn("[redis] unavailable"));
  }

  httpServer.listen(config.port, () => {
    console.log(`API + Socket.io http://localhost:${config.port}`);
  });
}

main();
