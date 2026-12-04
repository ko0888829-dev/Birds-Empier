const BOT_TOKEN = process.env.BOT_TOKEN || "9287124035:AAFGsuqIJaVD_fERThEwYBkF3Gaf2pmD6eY";
const ADMIN_ID = Number(process.env.ADMIN_ID || "5330848428");

let cachedBotUsername = null;

async function tgApi(method, payload = {}) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  return res.json();
}

async function getBotUsername() {
  if (cachedBotUsername) return cachedBotUsername;
  const me = await tgApi("getMe");
  if (me?.ok && me.result?.username) {
    cachedBotUsername = me.result.username;
  }
  return cachedBotUsername || "BirdsEmpireBot";
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    const username = await getBotUsername();
    return res.status(200).json({ ok: true, bot: username });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const update = req.body || {};
    const msg = update.message;

    if (msg && msg.text) {
      const chatId = msg.chat.id;
      const from = msg.from || {};
      const firstName = from.first_name || "Farmer";
      const parts = msg.text.trim().split(/\s+/);
      const refParam = parts[1] ? `?start=${encodeURIComponent(parts[1])}` : "";
      const appUrl = `https://${req.headers.host}/${refParam}`;

      if (parts[0] === "/start") {
        await tgApi("sendMessage", {
          chat_id: chatId,
          text:
            `🐦 <b>Welcome to Birds Empire, ${firstName}!</b>\n\n` +
            `• Start with <b>0 birds</b> & claim <b>1,000 Welcome Coins</b>\n` +
            `• Buy 1 bird in <b>Packs</b> to start laying eggs\n` +
            `• Complete <b>Tasks</b>, invite <b>Friends</b> & <b>Withdraw</b>`,
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [
              [{ text: "🐣 Open Birds Empire", web_app: { url: appUrl } }]
            ]
          }
        });
      } else if (parts[0] === "/admin" && Number(from.id) === ADMIN_ID) {
        await tgApi("sendMessage", {
          chat_id: chatId,
          text: `🛡️ <b>Admin Panel</b>\nOpen the Mini App to manage Promo Codes, Tasks, Users & Withdrawals.`,
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [
              [{ text: "🛡️ Open Admin", web_app: { url: `https://${req.headers.host}/` } }]
            ]
          }
        });
      }
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
