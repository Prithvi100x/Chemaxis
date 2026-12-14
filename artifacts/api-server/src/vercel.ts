import type { IncomingMessage, ServerResponse } from "node:http";
import app from "./app.js";
import { logger } from "./lib/logger.js";
import { seedReports } from "./lib/seed.js";
import { connectDB } from "@workspace/db";

// Vercel Function entry point. The instance is reused across requests, so the
// MongoDB connection is opened once and shared; a failed attempt is retried on
// the next request instead of being cached.
let ready: Promise<void> | null = null;

function ensureReady(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await connectDB();
      logger.info("Connected to MongoDB");
      await seedReports();
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    await ensureReady();
  } catch (err) {
    logger.error({ err }, "Failed to connect to MongoDB");
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Database unavailable" }));
    return;
  }
  app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
