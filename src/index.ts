
import "dotenv/config";
import { createServer } from "node:http";
import { webhookCallback } from "grammy";
import { createTelegramBot } from "./bot.js";

const token = process.env.BOT_TOKEN;
const publicUrl = process.env.RENDER_EXTERNAL_URL;
const port = Number(process.env.PORT ?? 10000);
const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;

if (!token) {
  throw new Error("Missing BOT_TOKEN environment variable.");
}

if (!publicUrl) {
  throw new Error("Missing RENDER_EXTERNAL_URL.");
}

if (!webhookSecret) {
  throw new Error("Missing TELEGRAM_WEBHOOK_SECRET.");
}

if (!Number.isInteger(port) || port <= 0) {
  throw new Error("Invalid PORT environment variable.");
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

  if (
    req.method === "GET" &&
    (pathname === "/" || pathname === "/health")
  ) {
    res.writeHead(200, {
      "content-type": "application/json"
    });

    res.end(JSON.stringify({
      ok: true,
      service: "cx-otp-hub-telegram",
      status: "running"
    }));

    return;
  }

  if (req.method === "POST" && pathname === webhookPath) {
    const receivedSecret =
      req.headers["x-telegram-bot-api-secret-token"];

    if (
      typeof receivedSecret !== "string" ||
      receivedSecret !== webhookSecret
    ) {
      res.writeHead(401, {
        "content-type": "text/plain"
      });
      res.end("Unauthorized");
      return;
    }

    try {
      await handleUpdate(req, res);
    } catch (error) {
      console.error(
        "Telegram webhook error:",
        error instanceof Error ? error.message : "Unknown error"
      );

      if (!res.headersSent) {
        res.writeHead(500);
        res.end("Internal Server Error");
      }
    }

    return;
  }

  res.writeHead(404, {
    "content-type": "application/json"
  });

  res.end(JSON.stringify({
    ok: false,
    error: "Not Found"
  }));
});

server.listen(port, "0.0.0.0", async () => {
  console.log(`CX OTP HUB server listening on port ${port}`);

  try {
    await bot.api.setWebhook(webhookUrl, {
      secret_token: webhookSecret
    });

    console.log("Telegram webhook registered successfully.");
  } catch (error) {
    console.error(
      "Failed to register Telegram webhook:",
      error instanceof Error ? error.message : "Unknown error"
    );
  }
});

async function shutdown() {
  console.log("Shutting down CX OTP HUB...");

  try {
    await bot.api.deleteWebhook();
  } catch (error) {
    console.error("Webhook cleanup error:", error);
  }

  server.close(() => {
    console.log("HTTP server closed.");
    process.exit(0);
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
