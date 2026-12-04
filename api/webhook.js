import { readPath, writePath } from "./_firebase.js";

const BOT_TOKEN = process.env.BOT_TOKEN || "9287124035:AAFGsuqIJaVD_fERThEwYBkF3Gaf2pmD6eY";
const ADMIN_ID = Number(process.env.ADMIN_ID || "5330848428");
const BOT_USERNAME = "Bd_Empier_Bot";
const PROMO_CHANNEL = "@G15Am";
const DEFAULT_WEBAPP_URL = process.env.WEBAPP_URL || "https://birds-empire.vercel.app";

function getAppUrl(req, startParam = "") {
  const proto = req.headers["x-forwarded-proto"] || "https";
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const base = host ? `${proto}://${host}` : DEFAULT_WEBAPP_URL;
  if (!startParam) return base;
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}start=${encodeURIComponent(startParam)}`;
}

async function tgCall(method, payload) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    return await res.json();
  } catch (err) {
    console.error("tgCall error:", err);
    return null;
  }
}

function defaultUser(id, firstName = "Farmer", username = "", photoUrl = "", referredBy = null) {
  const cleanUser = String(username || "").replace(/^@/, "").trim() || `user_${id}`;
  return {
    id: String(id),
    firstName: String(firstName || "Farmer").trim() || "Farmer",
    username: cleanUser,
    photoUrl: String(photoUrl || "").trim(),
    referredBy: referredBy || null,
    coins: 0,
    welcomeClaimed: false,
    eggs: 0,
    basketEggs: 0,
    basketHours: 8,
    lastTick: Date.now(),
    dailyStreak: 0,
    lastDailyLoginAt: 0,
    withdrawCount: 0,
    hasDeposited: false,
    totalDepositedUsd: 0,
    birds: { yellow: 0, green: 0, red: 0, blue: 0, eagle: 0 },
    completedTasks: [],
    dailyTaskClaims: {},
    redeemedPromoCodes: [],
    referrals: [],
    deposits: [],
    banned: false,
    history: []
  };
}

async function ensureUserFromTelegram(tgUser, startParam = "") {
  if (!tgUser?.id) return null;
  const uid = String(tgUser.id);
  const fullName = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(" ").trim() || "Farmer";
  const cleanUser = String(tgUser.username || "").replace(/^@/, "").trim() || `user_${uid}`;

  let users = await readPath("bird_farm/users", null);
  if (!users || typeof users !== "object") users = {};

  if (!users[uid]) {
    const refId = String(startParam || "").trim();
    const validRef = refId && refId !== uid && users[refId] ? refId : null;
    users[uid] = defaultUser(uid, fullName, cleanUser, "", validRef);

    if (validRef) {
      const inviter = users[validRef];
      inviter.referrals = inviter.referrals || [];
      if (!inviter.referrals.some(r => r.id === uid)) {
        inviter.referrals.push({ id: uid, username: cleanUser });
        inviter.coins = (Number(inviter.coins) || 0) + 250;
        inviter.history = [
          { title: `Referral @${cleanUser}`, delta: "+250 🪙", time: new Date().toLocaleTimeString() },
          ...(inviter.history || [])
        ].slice(0, 25);
      }
    }
    await writePath("bird_farm/users", users);
  } else {
    let updated = false;
    if (fullName && users[uid].firstName !== fullName) {
      users[uid].firstName = fullName;
      updated = true;
    }
    if (tgUser.username && users[uid].username !== cleanUser) {
      users[uid].username = cleanUser;
      updated = true;
    }
    if (updated) {
      await writePath(`bird_farm/users/${uid}`, users[uid]);
    }
  }

  return users[uid];
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({ ok: true, bot: BOT_USERNAME, status: "webhook active" });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const update = req.body || {};

    if (update.message) {
      const msg = update.message;
      const chatId = msg.chat?.id;
      const text = String(msg.text || "").trim();
      const from = msg.from || {};

      if (!chatId) return res.status(200).json({ ok: true });

      if (text.startsWith("/start")) {
        const parts = text.split(/\s+/);
        const startParam = parts[1] || "";
        await ensureUserFromTelegram(from, startParam);

        const appUrl = getAppUrl(req, startParam);
        const name = [from.first_name, from.last_name].filter(Boolean).join(" ") || "Farmer";

        await tgCall("sendMessage", {
          chat_id: chatId,
          text:
            `🐣 <b>Welcome to Birds Empire, ${name}!</b>\n\n` +
            `• Buy birds in <b>Packs</b> to mine eggs every hour\n` +
            `• Claim daily rewards, complete tasks & promo codes in <b>${PROMO_CHANNEL}</b>\n` +
            `• Withdraw eggs in <b>GRAM</b> directly from your Wallet\n\n` +
            `Tap the button below to launch the game!`,
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [
              [{ text: "🚀 Play Birds Empire", web_app: { url: appUrl } }],
              [{ text: "📢 Join Promo Channel (@G15Am)", url: "https://t.me/G15Am" }]
            ]
          }
        });
      } else if (text === "/help") {
        const appUrl = getAppUrl(req);
        await tgCall("sendMessage", {
          chat_id: chatId,
          text:
            `ℹ️ <b>Birds Empire Commands</b>\n` +
            `/start — Open mini app\n` +
            `/help — Show bot info`,
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [
              [{ text: "🚀 Open Birds Empire", web_app: { url: appUrl } }]
            ]
          }
        });
      }
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("Webhook handler error:", err);
    return res.status(200).json({ ok: true });
  }
}
