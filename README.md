# CX OTP HUB Telegram Bot — Render Web Service

Node.js/TypeScript Telegram bot using Telegram webhooks. It connects only to CX OTP HUB's authorized test-number and simulated-OTP API.

## Deploy using Render's free Web Service (no Blueprint)

1. Extract this ZIP and push the **contents** to a GitHub repository.
2. Open https://dashboard.render.com/.
3. Click **New + → Web Service** (do not choose Blueprint).
4. Connect the GitHub repository.
5. Configure:
   - **Name:** `cx-otp-hub-telegram`
   - **Language/Runtime:** Node
   - **Branch:** `main` (or your repository's default branch)
   - **Root Directory:** leave blank
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
6. In **Environment**, add these variables:

| Key | Value |
|---|---|
| `BOT_TOKEN` | Telegram bot token from BotFather |
| `CX_OTP_API_KEY` | Your CX OTP HUB API key |
| `CX_OTP_API_URL` | Full API URL ending `/api/public-routes/v1` |
| `TELEGRAM_WEBHOOK_SECRET` | A random secret string (use a long random value) |
| `ALLOWED_TELEGRAM_USER_IDS` | Optional comma-separated Telegram numeric IDs |

7. Click **Create Web Service**.
8. Once deployed, Render provides `RENDER_EXTERNAL_URL` and `PORT` automatically. The app registers the Telegram webhook on startup.
9. Open `https://YOUR-SERVICE.onrender.com/health`. It should return `{"ok":true,"service":"cx-otp-hub-telegram"}`.
10. Send `/start` to your Telegram bot.

## Important free-plan notes

- Choose **Free** as the instance type during Web Service creation. This is separate from Blueprint deployment.
- Render free web services can spin down after 15 minutes without inbound traffic and can take around a minute to wake. Telegram updates arriving while the service sleeps may be delayed.
- Free services have usage and availability limits that Render may change. Check the current plan details in Render before deploying.
- Keep the service's public URL stable; if it changes, redeploy/restart so the bot can register its webhook URL again.
- Do not run another polling process with the same Telegram bot token while webhook mode is active.

## Local development

```bash
npm install
cp .env.example .env
# Fill in BOT_TOKEN, CX_OTP_API_KEY, CX_OTP_API_URL
npm run dev
```

For local development, the webhook entry point expects a public HTTPS URL. Use Render for webhook hosting.

## Security

- Never commit `.env`.
- API key stays server-side and is not logged.
- Webhook requests are checked against `TELEGRAM_WEBHOOK_SECRET`.
- Restrict access with `ALLOWED_TELEGRAM_USER_IDS` for private test deployments.


## Telegram Admin Panel and animations

Set `ADMIN_TELEGRAM_USER_IDS` to comma-separated Telegram numeric user IDs, for example:

```env
ADMIN_TELEGRAM_USER_IDS=123456789,987654321
```

Restart/redeploy the service, then open the bot and send `/admin`. Only IDs listed in this variable can open the inline admin panel.

Admin panel actions:
- Account: reads `/account`
- Usage: reads `/usage`
- Transactions: reads `/transactions`
- Countries: reads `/countries`

The country-order flow displays an animated progress message while the simulated OTP request is being processed, then edits the same message with the completed OTP. The animation is a Telegram message edit effect, not a video/GIF.
