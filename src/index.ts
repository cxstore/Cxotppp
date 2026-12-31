import "dotenv/config";
import { createServer } from "node:http";
import { webhookCallback } from "grammy";
import { createTelegramBot } from "./bot.js";

const token = process.env.BOT_TOKEN;
const publicUrl = process.env.RENDER_EXTERNAL_URL;
const port = Number(process.env.PORT ?? 10000);
const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;

if (!token) throw new Error("Missing BOT_TOKEN environment variable.");
if (!publicUrl) throw new Error("Missing RENDER_EXTERNAL_URL. Deploy this service on Render or set its public HTTPS URL.");
if (!webhookSecret) throw new Error("Missing TELEGRAM_WEBHOOK_SECRET.");

const bot = createTelegramBot(token);
const webhookPath = "/telegram-webhook";
const handleUpdate = webhookCallback(bot, "http");

const server = createServer(async (req, res) => {
  // Normalize the requested path so /health, /health/, and /health?check=1 work.
  const pathname = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`).pathname.replace(/\\/+$/, "") || "/";

  if (req.method === "GET" && (pathname === "/health" || pathname === "/")) {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, service: "cx-otp-hub-telegram" }));
    return;
  }

  if (req.method === "POST" && pathname === webhookPath) {
    if (req.headers["x-telegram-bot-api-secret-token"] !== webhookSecret) {
      res.writeHead(401);
      res.end("Unauthorized");
      return;
    }

    try {
      await handleUpdate(req, res);
    } catch (error) {
      console.error("Webhook update failed:", error instanceof Error ? error.message : "Unknown error");
      if (!res.headersSent) {
        res.writeHead(500);
        res.end("Webhook processing failed");
      }
    }
    return;
  }

  res.writeHead(404);
  res.end("Not found");
});

server.listen(port, "0.0.0.0", async () => {
  const webhookUrl = `${publicUrl}${webhookPath}`;
  try {
    await bot.api.setWebhook(webhookUrl, {
      secret_token: webhookSecret,
      allowed_updates: ["message", "callback_query"]
    });
    console.log(`CX OTP HUB webhook server listening on port ${port}`);
    console.log("Telegram webhook registered.");
  } catch (error) {
    console.error("Could not register Telegram webhook:", error instanceof Error ? error.message : "Unknown error");
    process.exit(1);
  }
});

async function shutdown(signal: string) {
  console.log(`Received ${signal}; shutting down…`);
  try {
    await bot.api.deleteWebhook();
  } catch {
    // Render may already be terminating the process.
  }
  server.close(() => process.exit(0));
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
