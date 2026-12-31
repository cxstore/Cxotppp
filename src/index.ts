const server = createServer(async (req, res) => {
  const pathname = new URL(
    req.url ?? "/",
    `http://${req.headers.host ?? "localhost"}`
  ).pathname.replace(/\/+$/, "") || "/";

  if (req.method === "GET" && (pathname === "/health" || pathname === "/")) {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      ok: true,
      service: "cx-otp-hub-telegram"
    }));
    return;
  }

  if (req.method === "POST" && pathname === webhookPath) {
    // बाकी तुम्हारा पुराना webhook code यहाँ रहेगा
