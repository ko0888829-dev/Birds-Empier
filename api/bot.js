const BOT_TOKEN = process.env.BOT_TOKEN || "9287124035:AAFGsuqIJaVD_fERThEwYBkF3Gaf2pmD6eY";
const ADMIN_ID = Number(process.env.ADMIN_ID || "5330848428");

async function tgApi(method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  return res.json();
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({ ok: true, bot: "Bird Farm Bot Webhook Active" });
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
      const appUrl = `https://${req.headers.host}/`;

      if (msg.text.startsWith("/start")) {
        await tgApi("sendMessage", {
          chat_id: chatId,
          text:
            `🐦 <b>Welcome to Bird Farm, ${firstName}!</b>\n\n` +
            `• Start with <b>0 birds</b> & claim <b>1,000 Welcome Coins</b>\n` +
            `• Buy your first bird & collect eggs\n` +
            `• Redeem promo codes, complete tasks & withdraw\n\n` +
            `Admin ID: <code>${ADMIN_ID}</code>`,
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [
              [{ text: "🐣 Open Bird Farm", web_app: { url: appUrl } }]
            ]
          }
        });
      } else if (msg.text === "/admin" && Number(from.id) === ADMIN_ID) {
        await tgApi("sendMessage", {
          chat_id: chatId,
          text: `🛡️ <b>Admin Control</b>\nOpen the Mini App and tap <b>Admin</b> tab to manage Promo Codes, Tasks, Users, and Withdrawals.`,
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [
              [{ text: "🛡️ Open Admin Panel", web_app: { url: appUrl } }]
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
