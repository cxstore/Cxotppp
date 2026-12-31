
import "dotenv/config";
import { createServer } from "node:http";
import { webhookCallback } from "grammy";
import { createTelegramBot } from "./bot.js";

const token = process.env.BOT_TOKEN?.trim();
const publicUrl = process.env.RENDER_EXTERNAL_URL?.trim();
const rawPort = process.env.PORT?.trim();
const port = rawPort ? Number(rawPort) : 10000;
const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();

if (!token) {
  throw new Error("Missing BOT_TOKEN environment variable.");
}

if (!publicUrl) {
  throw new Error("Missing RENDER_EXTERNAL_URL.");
}

if (!webhookSecret) {
  throw new Error("Missing TELEGRAM_WEBHOOK_SECRET.");
}

if (
  !Number.isInteger(port) ||
  port < 1 ||
  port > 65535
) {
  throw new Error(
    `Invalid PORT environment variable: ${process.env.PORT}`
  );
}

const bot = createTelegramBot(token);
const webhookPath = "/telegram-webhook";
const handleUpdate = webhookCallback(bot, "http");

const baseUrl = publicUrl.replace(/\/+$/, "");
const webhookUrl = `${baseUrl}${webhookPath}`;

const server = createServer(async (req, res) => {
  const pathname = new URL(
    req.url ?? "/",
    `http://${req.headers.host ?? "localhost"}`
  ).pathname.replace(/\/+$/, "") || "/";

  // Health check
  if (req.method === "GET" && (pathname === "/health" || pathname === "/")) {
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    });

    res.end(
      JSON.stringify({
        success: true,
        status: "ok",
        service: "CX OTP HUB",
        timestamp: new Date().toISOString()
      })
    );
    return;
  }

  // Telegram webhook
  if (req.method === "POST" && pathname === webhookPath) {
    const receivedSecret =
      req.headers["x-telegram-bot-api-secret-token"];

    if (
      typeof receivedSecret !== "string" ||
      receivedSecret !== webhookSecret
    ) {
      res.writeHead(403, {
        "Content-Type": "application/json"
      });
      res.end(JSON.stringify({
        success: false,
        error: "FORBIDDEN"
      }));
      return;
    }

    try {
      await handleUpdate(req, res);
    } catch (error) {
      console.error("Telegram webhook error:", error);

      if (!res.headersSent) {
        res.writeHead(500, {
          "Content-Type": "application/json"
        });
        res.end(JSON.stringify({
          success: false,
          error: "WEBHOOK_ERROR"
        }));
      }
    }

    return;
  }

  // Unknown route
  res.writeHead(404, {
    "Content-Type": "application/json"
  });

  res.end(JSON.stringify({
    success: false,
    error: "NOT_FOUND"
  }));
});

async function startServer() {
  try {
    await bot.api.setWebhook(webhookUrl, {
      secret_token: webhookSecret,
      allowed_updates: ["message", "callback_query"]
    });

    console.log("Telegram webhook registered:", webhookUrl);

    server.listen(port, "0.0.0.0", () => {
      console.log(`CX OTP HUB listening on port ${port}`);
      console.log(`Health check: ${baseUrl}/health`);
    });
  } catch (error) {
    console.error("Failed to start CX OTP HUB:", error);
    process.exit(1);
  }
}

startServer();

async function shutdown(signal: string) {
  console.log(`${signal} received. Shutting down...`);

  try {
    await bot.api.deleteWebhook();
  } catch (error) {
    console.error("Failed to delete webhook:", error);
  }

  server.close(() => {
    process.exit(0);
  });

  setTimeout(() => process.exit(1), 10000).unref();
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
