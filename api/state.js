import { readPath, writePath } from "./_firebase.js";

const BOT_TOKEN = process.env.BOT_TOKEN || "9287124035:AAFGsuqIJaVD_fERThEwYBkF3Gaf2pmD6eY";
const ADMIN_ID = Number(process.env.ADMIN_ID || "5330848428");
const BOT_USERNAME = "Bd_Empier_Bot";
const PROMO_CHANNEL = "@G15Am";

const BIRD_RATES = { yellow: 12, green: 30, red: 80, blue: 240 };

function defaultUser(id, firstName = "Farmer", username = "player", referredBy = null) {
  return {
    id: String(id),
    firstName,
    username,
    referredBy: referredBy || null,
    coins: 0,
    welcomeClaimed: false,
    eggs: 0,
    basketEggs: 0,
    basketHours: 8,
    lastTick: Date.now(),
    birds: { yellow: 0, green: 0, red: 0, blue: 0 },
    completedTasks: [],
    referrals: [],
    banned: false,
    history: []
  };
}

function syncBasket(u, now = Date.now()) {
  if (!u.birds) u.birds = { yellow: 0, green: 0, red: 0, blue: 0 };
  const ratePerHour = Object.entries(BIRD_RATES).reduce(
    (sum, [k, r]) => sum + (Number(u.birds[k]) || 0) * r,
    0
  );
  const cap = ratePerHour * (Number(u.basketHours) || 8);
  const prevTick = Number(u.lastTick) || now;
  const elapsedSec = Math.max(0, (now - prevTick) / 1000);

  if (ratePerHour > 0 && cap > 0) {
    const produced = (ratePerHour / 3600) * elapsedSec;
    u.basketEggs = Math.min(cap, (Number(u.basketEggs) || 0) + produced);
  } else {
    u.basketEggs = Math.min(cap, Number(u.basketEggs) || 0);
  }
  u.lastTick = now;
  return u;
}

async function tgCall(method, payload) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    return await res.json();
  } catch (_) {
    return null;
  }
}

async function notifyAdmin(text) {
  await tgCall("sendMessage", {
    chat_id: ADMIN_ID,
    text,
    parse_mode: "HTML"
  });
}

async function postPromoToChannel({ code, reward, usesLeft }) {
  const text =
    `🎁 <b>NEW PROMO CODE</b> 🎁\n\n` +
    `👉 <code>${code}</code> 👈\n` +
    `<i>Tap the code to copy it</i>\n\n` +
    `💰 Reward: <b>${Number(reward).toLocaleString()} coins</b>\n` +
    `👥 Only the first <b>${Number(usesLeft).toLocaleString()} players</b>\n` +
    `⏳ Valid for <b>24 h</b>\n\n` +
    `🎮 Game 'n ✅ Tasks 'n 🎟 Promo code`;

  return tgCall("sendMessage", {
    chat_id: PROMO_CHANNEL,
    text,
    parse_mode: "HTML"
  });
}

async function ensureBootstrapped() {
  let promoCodes = await readPath("bird_farm/promoCodes", null);
  if (!Array.isArray(promoCodes) || promoCodes.length === 0) {
    promoCodes = [{ code: "WELCOME1000", reward: 1000, usesLeft: 100 }];
    await writePath("bird_farm/promoCodes", promoCodes);
  }

  let tasks = await readPath("bird_farm/tasks", null);
  if (!Array.isArray(tasks) || tasks.length === 0) {
    tasks = [
      { id: "task_1", title: "Join Official Channel", url: "https://t.me/G15Am", reward: 250 },
      { id: "task_2", title: "Share Bot with Friends", url: "https://t.me/Bd_Empier_Bot", reward: 150 }
    ];
    await writePath("bird_farm/tasks", tasks);
  }

  let withdrawals = await readPath("bird_farm/withdrawals", null);
  if (!Array.isArray(withdrawals)) {
    withdrawals = [];
    await writePath("bird_farm/withdrawals", withdrawals);
  }

  let users = await readPath("bird_farm/users", null);
  if (!users || typeof users !== "object") {
    users = {};
    await writePath("bird_farm/users", users);
  }

  return { users, promoCodes, tasks, withdrawals };
}

export default async function handler(req, res) {
  try {
    const now = Date.now();
    const dbState = await ensureBootstrapped();

    if (req.method === "GET") {
      const uid = String(req.query.userId || ADMIN_ID);
      const refId = String(req.query.referrerId || "").trim();
      const firstName = String(req.query.firstName || "Farmer");
      const username = String(req.query.username || "player");

      let changed = false;
      if (!dbState.users[uid]) {
        const validRef = refId && refId !== uid && dbState.users[refId] ? refId : null;
        dbState.users[uid] = defaultUser(uid, firstName, username, validRef);
        changed = true;

        if (validRef) {
          const inviter = dbState.users[validRef];
          inviter.referrals = inviter.referrals || [];
          if (!inviter.referrals.some(r => r.id === uid)) {
            inviter.referrals.push({ id: uid, username });
            inviter.coins += 250;
            inviter.history = [
              { title: `Referral @${username}`, delta: "+250 🪙", time: new Date().toLocaleTimeString() },
              ...(inviter.history || [])
            ].slice(0, 20);
          }
        }
      } else {
        dbState.users[uid].firstName = firstName;
        dbState.users[uid].username = username;
      }

      const beforeBasket = dbState.users[uid].basketEggs || 0;
      syncBasket(dbState.users[uid], now);
      if (Math.abs((dbState.users[uid].basketEggs || 0) - beforeBasket) >= 0.01) {
        changed = true;
      }

      if (changed) {
        await writePath("bird_farm/users", dbState.users);
      }

      const isAdmin = Number(uid) === ADMIN_ID;
      return res.status(200).json({
        ok: true,
        botUsername: BOT_USERNAME,
        promoChannel: PROMO_CHANNEL,
        user: dbState.users[uid],
        promoCodes: dbState.promoCodes,
        tasks: dbState.tasks,
        withdrawals: isAdmin ? dbState.withdrawals : dbState.withdrawals.filter(w => w.userId === uid),
        allUsers: isAdmin ? Object.values(dbState.users) : []
      });
    }

    if (req.method !== "POST") {
      return res.status(405).json({ error: "Method not allowed" });
    }

    const { action, userId, firstName, username, payload = {} } = req.body || {};
    const uid = String(userId || ADMIN_ID);
    if (!dbState.users[uid]) {
      dbState.users[uid] = defaultUser(uid, firstName, username);
    }
    const u = dbState.users[uid];
    if (firstName) u.firstName = firstName;
    if (username) u.username = username;

    if (u.banned && action !== "admin_adjust_user") {
      return res.status(403).json({ ok: false, error: "Account is banned by Admin." });
    }

    syncBasket(u, now);
    const isAdmin = Number(uid) === ADMIN_ID;
    let channelPosted = false;

    switch (action) {
      case "claim_welcome": {
        if (u.welcomeClaimed) {
          return res.status(400).json({ ok: false, error: "Welcome bonus has already been claimed." });
        }
        u.welcomeClaimed = true;
        u.coins += 1000;
        u.history = [
          { title: "Welcome Bonus", delta: "+1 000 🪙", time: new Date().toLocaleTimeString() },
          ...(u.history || [])
        ].slice(0, 20);
        await writePath(`bird_farm/users/${uid}`, u);
        break;
      }

      case "buy_bird": {
        const { birdId, qty = 1, cost = 1000 } = payload;
        const total = Number(cost) * Number(qty);
        if (u.coins < total) {
          return res.status(400).json({ ok: false, error: "Insufficient coins to purchase this bird." });
        }
        u.coins -= total;
        u.birds = u.birds || { yellow: 0, green: 0, red: 0, blue: 0 };
        u.birds[birdId] = (u.birds[birdId] || 0) + Number(qty);
        u.history = [
          { title: `Bought ${qty}x ${birdId}`, delta: `-${total} 🪙`, time: new Date().toLocaleTimeString() },
          ...(u.history || [])
        ].slice(0, 20);
        await writePath(`bird_farm/users/${uid}`, u);
        break;
      }

      case "collect_eggs": {
        const amt = Math.floor(Number(u.basketEggs || 0));
        if (amt <= 0) {
          return res.status(400).json({ ok: false, error: "Your mining basket has 0 eggs right now." });
        }
        u.eggs = (Number(u.eggs) || 0) + amt;
        u.basketEggs = Math.max(0, Number(u.basketEggs || 0) - amt);
        u.lastTick = now;
        u.history = [
          { title: "Collected eggs", delta: `+${amt} 🥚`, time: new Date().toLocaleTimeString() },
          ...(u.history || [])
        ].slice(0, 20);
        await writePath(`bird_farm/users/${uid}`, u);
        break;
      }

      case "redeem_promo": {
        const code = String(payload.code || "").trim().toUpperCase();
        const item = dbState.promoCodes.find(p => p.code === code);
        if (!item || item.usesLeft <= 0) {
          return res.status(400).json({ ok: false, error: "This promo code is invalid or already claimed out." });
        }
        item.usesLeft -= 1;
        u.coins += Number(item.reward);
        u.history = [
          { title: `Promo ${code}`, delta: `+${item.reward} 🪙`, time: new Date().toLocaleTimeString() },
          ...(u.history || [])
        ].slice(0, 20);
        await writePath("bird_farm/promoCodes", dbState.promoCodes);
        await writePath(`bird_farm/users/${uid}`, u);
        break;
      }

      case "complete_task": {
        const task = dbState.tasks.find(t => t.id === payload.taskId);
        if (!task) return res.status(404).json({ ok: false, error: "Task could not be found." });
        u.completedTasks = u.completedTasks || [];
        if (!u.completedTasks.includes(task.id)) {
          u.completedTasks.push(task.id);
          u.coins += Number(task.reward);
          u.history = [
            { title: task.title, delta: `+${task.reward} 🪙`, time: new Date().toLocaleTimeString() },
            ...(u.history || [])
          ].slice(0, 20);
          await writePath(`bird_farm/users/${uid}`, u);
        }
        break;
      }

      case "withdraw": {
        const amount = Number(payload.amount || 0);
        const method = String(payload.method || "GRAM");
        const address = String(payload.address || "").trim();
        if (amount < 1000) return res.status(400).json({ ok: false, error: "Minimum withdrawal is 1,000 eggs." });
        if (u.eggs < amount) return res.status(400).json({ ok: false, error: "Not enough eggs in your balance." });
        if (!address) return res.status(400).json({ ok: false, error: "Please enter a valid wallet address or @username." });

        u.eggs -= amount;
        const reqItem = {
          id: "WD_" + Date.now().toString().slice(-6),
          userId: uid,
          username: u.username,
          amount,
          method,
          address,
          status: "Pending",
          time: new Date().toLocaleTimeString()
        };
        dbState.withdrawals.unshift(reqItem);
        u.history = [
          { title: `Withdraw ${method}`, delta: `-${amount} 🥚`, time: reqItem.time },
          ...(u.history || [])
        ].slice(0, 20);

        await writePath(`bird_farm/users/${uid}`, u);
        await writePath("bird_farm/withdrawals", dbState.withdrawals);

        await notifyAdmin(
          `💸 <b>New Withdraw Request (@${BOT_USERNAME})</b>\n` +
          `• ID: <code>${reqItem.id}</code>\n` +
          `• User: <code>${uid}</code> (@${u.username})\n` +
          `• Amount: <b>${amount} Eggs</b> (${method})\n` +
          `• Address: <code>${address}</code>`
        );
        break;
      }

      case "admin_create_promo": {
        if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin permission required." });
        const code =
          String(payload.code || "").trim().toUpperCase() ||
          ("BD" + Math.random().toString(36).slice(2, 8).toUpperCase());
        const reward = Math.max(10, Number(payload.reward || 250));
        const usesLeft = Math.max(1, Number(payload.usesLeft || 2500));
        const newPromo = { code, reward, usesLeft };
        dbState.promoCodes.unshift(newPromo);
        await writePath("bird_farm/promoCodes", dbState.promoCodes);

        const chRes = await postPromoToChannel(newPromo);
        channelPosted = Boolean(chRes?.ok);
        break;
      }

      case "admin_create_task": {
        if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin permission required." });
        const title = String(payload.title || "").trim();
        const url = String(payload.url || "https://t.me/G15Am").trim();
        const reward = Math.max(10, Number(payload.reward || 150));
        if (!title) return res.status(400).json({ ok: false, error: "Task title is required." });
        dbState.tasks.unshift({ id: "task_" + Date.now(), title, url, reward });
        await writePath("bird_farm/tasks", dbState.tasks);
        break;
      }

      case "admin_delete_task": {
        if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin permission required." });
        dbState.tasks = dbState.tasks.filter(t => t.id !== payload.taskId);
        await writePath("bird_farm/tasks", dbState.tasks);
        break;
      }

      case "admin_adjust_user": {
        if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin permission required." });
        const targetId = String(payload.targetUserId || "");
        const target = dbState.users[targetId];
        if (!target) return res.status(404).json({ ok: false, error: "Target user ID not found." });
        if (typeof payload.coinsDelta === "number") target.coins = Math.max(0, target.coins + payload.coinsDelta);
        if (typeof payload.eggsDelta === "number") target.eggs = Math.max(0, target.eggs + payload.eggsDelta);
        if (typeof payload.banned === "boolean") target.banned = payload.banned;
        await writePath(`bird_farm/users/${targetId}`, target);
        break;
      }

      case "admin_withdraw_status": {
        if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin permission required." });
        const wd = dbState.withdrawals.find(w => w.id === payload.withdrawId);
        if (!wd) return res.status(404).json({ ok: false, error: "Withdraw request not found." });
        wd.status = payload.status || "Approved";
        if (wd.status === "Rejected" && dbState.users[wd.userId]) {
          dbState.users[wd.userId].eggs += wd.amount;
          await writePath(`bird_farm/users/${wd.userId}`, dbState.users[wd.userId]);
        }
        await writePath("bird_farm/withdrawals", dbState.withdrawals);
        break;
      }

      default:
        return res.status(400).json({ ok: false, error: "Unknown action." });
    }

    return res.status(200).json({
      ok: true,
      botUsername: BOT_USERNAME,
      promoChannel: PROMO_CHANNEL,
      channelPosted,
      user: dbState.users[uid],
      promoCodes: dbState.promoCodes,
      tasks: dbState.tasks,
      withdrawals: isAdmin ? dbState.withdrawals : dbState.withdrawals.filter(w => w.userId === uid),
      allUsers: isAdmin ? Object.values(dbState.users) : []
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
