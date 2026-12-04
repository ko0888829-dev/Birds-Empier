import { readPath, writePath } from "./api/_firebase.js";

const BOT_TOKEN = process.env.BOT_TOKEN || "9287124035:AAFGsuqIJaVD_fERThEwYBkF3Gaf2pmD6eY";
const ADMIN_ID = Number(process.env.ADMIN_ID || "5330848428");
const BOT_USERNAME = "Bd_Empier_Bot";
const PROMO_CHANNEL = "@G15Am";
const MINI_APP_URL = process.env.MINI_APP_URL || "https://birds-empire.vercel.app";

async function tgCall(method, payload = {}) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  return res.json();
}

async function sendWelcome(chatId, fromUser = {}, startPayload = "") {
  const firstName = fromUser.first_name || "Farmer";
  const uid = String(fromUser.id || chatId);
  const refNote = startPayload && startPayload !== uid ? `\n🤝 Invited by ID: <code>${startPayload}</code>` : "";

  const text =
    `🐤 <b>Welcome to Birds Empire, ${firstName}!</b>\n\n` +
    `Buy birds with coins, mine eggs in your ring, complete daily tasks & sponsor channels, redeem promo codes from <b>${PROMO_CHANNEL}</b>, and withdraw in GRAM / TON / USDT.${refNote}\n\n` +
    `🔗 Your invite link:\n<code>https://t.me/${BOT_USERNAME}?start=${uid}</code>`;

  return tgCall("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [{ text: "🎮 Open Birds Empire", web_app: { url: MINI_APP_URL } }],
        [{ text: "🎟 Promo Channel (@G15Am)", url: "https://t.me/G15Am" }]
      ]
    }
  });
}

async function handleUpdate(update) {
  if (update.callback_query) {
    await tgCall("answerCallbackQuery", { callback_query_id: update.callback_query.id });
    return;
  }

  const msg = update.message;
  if (!msg || !msg.text) return;

  const chatId = msg.chat.id;
  const text = msg.text.trim();
  const fromUser = msg.from || {};

  if (text.startsWith("/start")) {
    const parts = text.split(/\s+/);
    const startPayload = parts[1] || "";
    await sendWelcome(chatId, fromUser, startPayload);
    return;
  }

  if (text === "/help") {
    const adminTip =
      Number(fromUser.id) === ADMIN_ID
        ? "\n\n🛡️ <b>Admin Tip:</b> Open the Mini App to create promos (auto-posts to @G15Am), manage tasks, and approve/reject deposits & withdrawals."
        : "";

    await tgCall("sendMessage", {
      chat_id: chatId,
      text:
        `📖 <b>Birds Empire Bot Commands</b>\n\n` +
        `• /start — Launch the mini app & get your referral link\n` +
        `• /promo — View latest active promo code\n` +
        `• /help — Show this help menu${adminTip}`,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [[{ text: "🎮 Play Birds Empire", web_app: { url: MINI_APP_URL } }]]
      }
    });
    return;
  }

  if (text === "/promo") {
    const promos = await readPath("bird_farm/promoCodes", []);
    const active = Array.isArray(promos) ? promos.find(p => Number(p.usesLeft) > 0) : null;

    if (!active) {
      await tgCall("sendMessage", {
        chat_id: chatId,
        text: `🎟 No active promo codes right now. Check <b>${PROMO_CHANNEL}</b> for new drops!`,
        parse_mode: "HTML"
      });
      return;
    }

    await tgCall("sendMessage", {
      chat_id: chatId,
      text:
        `🎟 <b>Active Promo Code</b>\n\n` +
        `Code: <code>${active.code}</code>\n` +
        `Reward: <b>+${Number(active.reward).toLocaleString()} Coins</b>\n` +
        `Remaining claims: <b>${Number(active.usesLeft).toLocaleString()}</b>`,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [[{ text: "🎮 Open App to Redeem", web_app: { url: MINI_APP_URL } }]]
      }
    });
  }
}

export default async function handler(req, res) {
  if (req.method === "POST") {
    try {
      await handleUpdate(req.body || {});
      return res.status(200).json({ ok: true });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  }
  return res.status(200).json({ ok: true, bot: BOT_USERNAME, status: "running" });
}

// Standalone polling mode if run directly via `node bot.js`
const isMain =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  process.argv[1].endsWith("bot.js");

if (isMain) {
  let offset = 0;
  console.log(`@${BOT_USERNAME} polling started...`);
  while (true) {
    try {
      const data = await tgCall("getUpdates", { offset, timeout: 25 });
      if (data?.ok && Array.isArray(data.result)) {
        for (const upd of data.result) {
          offset = upd.update_id + 1;
          await handleUpdate(upd);
        }
      }
    } catch (_) {
      await new Promise(r => setTimeout(r, 2000));
    }
  }
}
