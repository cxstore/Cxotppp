
import { Bot, InlineKeyboard } from "grammy";
import {
  CxOtpApiError,
  cxOtpClient,
  type Country,
  type InventoryNumber
} from "./client.js";
import { createRequestAndWaitForOtp } from "./otp.js";

function getInventoryItems(payload: unknown): InventoryNumber[] {
  if (Array.isArray(payload)) {
    return payload.filter(
      (item): item is InventoryNumber =>
        !!item &&
        typeof item === "object" &&
        typeof (item as Record<string, unknown>).phone_number === "string"
    );
  }

  if (payload && typeof payload === "object") {
    const data = payload as Record<string, unknown>;

    for (const key of ["items", "inventory", "numbers", "results", "data"]) {
      if (Array.isArray(data[key])) {
        return getInventoryItems(data[key]);
      }
    }
  }

  return [];
}

function getCountryCode(country: Country): string {
  return String(country.country_code || country.dial_code || "");
}

function getCountryName(country: Country): string {
  return String(country.name || getCountryCode(country));
}

function errorText(error: unknown): string {
  if (error instanceof CxOtpApiError) {
    switch (error.code) {
      case "INVALID_API_KEY":
      case "API_KEY_DISABLED":
      case "API_KEY_REVOKED":
      case "MISSING_API_KEY":
        return "🔒 API key is not active. Contact the administrator.";

      case "NO_INVENTORY":
        return "📭 No test numbers are currently available for this country.";

      case "REQUEST_NOT_FOUND":
        return "Request not found.";

      case "RATE_LIMITED":
        return "⏳ API is busy. Please try again shortly.";

      default:
        return `⚠️ CX OTP HUB error: ${error.code}`;
    }
  }

  if (error instanceof Error) {
    console.error("Bot error:", error.message);
  } else {
    console.error("Unknown bot error.");
  }

  return "⚠️ Something went wrong. Please try again later.";
}

function prettyJson(value: unknown): string {
  const raw = JSON.stringify(value, null, 2) ?? String(value);
  return raw.length > 3500
    ? `${raw.slice(0, 3500)}\n…truncated`
    : raw;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char] ?? char);
}

export function createTelegramBot(token: string): Bot {
  const bot = new Bot(token);

  const allowedIds = new Set(
    (process.env.ALLOWED_TELEGRAM_USER_IDS ?? "")
      .split(",")
      .map(id => id.trim())
      .filter(Boolean)
  );

  const adminIds = new Set(
    (process.env.ADMIN_TELEGRAM_USER_IDS ?? "")
      .split(",")
      .map(id => id.trim())
      .filter(Boolean)
  );

  const isAdmin = (userId?: number) =>
    !!userId && adminIds.has(String(userId));

  bot.use(async (ctx, next) => {
    if (
      allowedIds.size > 0 &&
      (!ctx.from || !allowedIds.has(String(ctx.from.id)))
    ) {
      await ctx.reply("Access is restricted. Contact the administrator.");
      return;
    }

    await next();
  });

  const adminKeyboard = () =>
    new InlineKeyboard()
      .text("📊 Account", "admin:account")
      .text("📈 Usage", "admin:usage")
      .row()
      .text("💳 Transactions", "admin:transactions")
      .text("🌍 Countries", "admin:countries")
      .row()
      .text("🔄 Refresh", "admin:home");

  async function showAdminHome(ctx: any) {
    await ctx.reply(
      "🛠 <b>CX OTP HUB — Admin Panel</b>\n\nChoose an action below.",
      {
        parse_mode: "HTML",
        reply_markup: adminKeyboard()
      }
    );
  }

  bot.command("start", async ctx => {
    try {
      const countries = await cxOtpClient.listCountries();
      const keyboard = new InlineKeyboard();

      let count = 0;

      for (const country of countries) {
        const code = getCountryCode(country);
        if (!code) continue;

        keyboard
          .text(
            `${getCountryName(country)} (${code})`,
            `country:${code}`
          )
          .row();

        count++;
      }

      if (!count) {
        await ctx.reply("No countries are currently enabled.");
        return;
      }

      await ctx.reply(
        "🌍 <b>CX OTP HUB</b>\n\nSelect a country for an authorized simulated OTP test:",
        {
          parse_mode: "HTML",
          reply_markup: keyboard
        }
      );
    } catch (error) {
      await ctx.reply(errorText(error));
    }
  });

  bot.command("admin", async ctx => {
    if (!isAdmin(ctx.from?.id)) {
      await ctx.reply("⛔ Admin access only.");
      return;
    }

    await showAdminHome(ctx);
  });

  bot.callbackQuery(
    /^admin:(home|account|usage|transactions|countries)$/,
    async ctx => {
      if (!isAdmin(ctx.from?.id)) {
        await ctx.answerCallbackQuery({
          text: "Admin access only.",
          show_alert: true
        });
        return;
      }

      const action = ctx.match[1];
      await ctx.answerCallbackQuery();

      try {
        if (action === "home") {
          await ctx.editMessageText(
            "🛠 <b>CX OTP HUB — Admin Panel</b>\n\nChoose an action below.",
            {
              parse_mode: "HTML",
              reply_markup: adminKeyboard()
            }
          );
          return;
        }

        let title = "";
        let data: unknown;

        if (action === "account") {
          title = "📊 Account";
          data = await cxOtpClient.getAccount();
        } else if (action === "usage") {
          title = "📈 API Usage";
          data = await cxOtpClient.getUsage();
        } else if (action === "transactions") {
          title = "💳 Transactions";
          data = await cxOtpClient.getTransactions();
        } else {
          title = "🌍 Enabled Countries";
          data = await cxOtpClient.listCountries();
        }

        await ctx.editMessageText(
          `<b>${title}</b>\n\n<pre>${escapeHtml(prettyJson(data))}</pre>`,
          {
            parse_mode: "HTML",
            reply_markup: new InlineKeyboard().text(
              "⬅️ Admin Menu",
              "admin:home"
            )
          }
        );
      } catch (error) {
        await ctx.editMessageText(
          escapeHtml(errorText(error)),
          {
            reply_markup: new InlineKeyboard().text(
              "⬅️ Admin Menu",
              "admin:home"
            )
          }
        ).catch(() => undefined);
      }
    }
  );

  bot.callbackQuery(/^country:(.+)$/, async ctx => {
    const countryCode = ctx.match[1];

    await ctx.answerCallbackQuery();

    let animationTimer: ReturnType<typeof setInterval> | undefined;

    try {
      await ctx.editMessageText("🔎 Checking available test inventory…");

      const inventoryPayload =
        await cxOtpClient.listInventory(countryCode);

      const inventory = getInventoryItems(inventoryPayload);

      const firstNumber = inventory.find(
        item => typeof item.phone_number === "string"
      );

      if (!firstNumber?.phone_number) {
        await ctx.editMessageText(
          "📭 No test numbers are currently available for this country."
        );
        return;
      }

      const frames = [
        "📨 Creating simulated OTP request",
        "📨 Creating simulated OTP request.",
        "📨 Creating simulated OTP request..",
        "📨 Creating simulated OTP request..."
      ];

      let frame = 0;

      await ctx.editMessageText(
        `📱 <b>Test number selected</b>\n` +
        `<code>${escapeHtml(firstNumber.phone_number)}</code>\n\n` +
        frames[0],
        { parse_mode: "HTML" }
      );

      animationTimer = setInterval(() => {
        frame = (frame + 1) % frames.length;

        void ctx.editMessageText(
          `📱 <b>Test number selected</b>\n` +
          `<code>${escapeHtml(firstNumber.phone_number)}</code>\n\n` +
          frames[frame],
          { parse_mode: "HTML" }
        ).catch(() => undefined);
      }, 1100);

      const result = await createRequestAndWaitForOtp(
        countryCode,
        firstNumber.phone_number
      );

      clearInterval(animationTimer);
      animationTimer = undefined;

      await ctx.editMessageText(
        `✅ <b>Simulated OTP received</b>\n\n` +
        `🌍 Country: ${escapeHtml(countryCode)}\n` +
        `📱 Test number: <code>${escapeHtml(
          result.phoneNumber ?? firstNumber.phone_number
        )}</code>\n` +
        `🔐 OTP: <code>${escapeHtml(result.otp)}</code>\n` +
        `🧪 Request: <code>${escapeHtml(result.requestId)}</code>\n\n` +
        `This is a simulated OTP for authorized testing only.`,
        { parse_mode: "HTML" }
      );
    } catch (error) {
      if (animationTimer) {
        clearInterval(animationTimer);
      }

      await ctx.editMessageText(errorText(error)).catch(() => undefined);
    }
  });

  bot.catch(error => {
    console.error(
      "Telegram bot update failed:",
      error.error instanceof Error
        ? error.error.message
        : "Unknown error"
    );
  });

  return bot;
}
