import { readPath, writePath } from "./_firebase.js";

const BOT_TOKEN = process.env.BOT_TOKEN || "9287124035:AAFGsuqIJaVD_fERThEwYBkF3Gaf2pmD6eY";
const ADMIN_ID = Number(process.env.ADMIN_ID || "5330848428");

let cachedBotUsername = null;

async function getBotUsername() {
  if (cachedBotUsername) return cachedBotUsername;
  try {
    const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getMe`);
    const data = await res.json();
    if (data?.ok && data.result?.username) {
      cachedBotUsername = data.result.username;
    }
  } catch (_) {}
  return cachedBotUsername || "BirdsEmpireBot";
}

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
    birds: { yellow: 0, green: 0, red: 0, blue: 0 },
    completedTasks: [],
    referrals: [],
    banned: false,
    history: []
  };
}

async function notifyAdmin(text) {
  try {
    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: ADMIN_ID, text, parse_mode: "HTML" })
    });
  } catch (_) {}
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
      { id: "task_1", title: "Join Official Channel", url: "https://t.me/telegram", reward: 250 },
      { id: "task_2", title: "Share Bird Farm with Friends", url: "https://t.me/telegram", reward: 150 }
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
    const dbState = await ensureBootstrapped();
    const botUsername = await getBotUsername();

    if (req.method === "GET") {
      const uid = String(req.query.userId || ADMIN_ID);
      const refId = String(req.query.referrerId || "").trim();
      const firstName = String(req.query.firstName || "Farmer");
      const username = String(req.query.username || "player");

      let changedUsers = false;
      if (!dbState.users[uid]) {
        const validRef = refId && refId !== uid && dbState.users[refId] ? refId : null;
        dbState.users[uid] = defaultUser(uid, firstName, username, validRef);
        changedUsers = true;

        if (validRef) {
          const inviter = dbState.users[validRef];
          inviter.referrals = inviter.referrals || [];
          if (!inviter.referrals.some(r => r.id === uid)) {
            inviter.referrals.push({ id: uid, username });
            inviter.coins += 250;
            inviter.history = [{ title: `Referral @${username}`, delta: "+250 🪙", time: new Date().toLocaleTimeString() }, ...(inviter.history || [])].slice(0, 20);
          }
        }
      } else {
        dbState.users[uid].firstName = firstName;
        dbState.users[uid].username = username;
      }

      if (changedUsers) {
        await writePath("bird_farm/users", dbState.users);
      }

      const isAdmin = Number(uid) === ADMIN_ID;
      return res.status(200).json({
        ok: true,
        botUsername,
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

    const isAdmin = Number(uid) === ADMIN_ID;

    switch (action) {
      case "claim_welcome": {
        if (u.welcomeClaimed) {
          return res.status(400).json({ ok: false, error: "Welcome bonus already claimed." });
        }
        u.welcomeClaimed = true;
        u.coins += 1000;
        u.history = [{ title: "Welcome Bonus", delta: "+1 000 🪙", time: new Date().toLocaleTimeString() }, ...(u.history || [])].slice(0, 20);
        await writePath(`bird_farm/users/${uid}`, u);
        break;
      }

      case "buy_bird": {
        const { birdId, qty = 1, cost = 1000 } = payload;
        const total = Number(cost) * Number(qty);
        if (u.coins < total) {
          return res.status(400).json({ ok: false, error: "Not enough coins." });
        }
        u.coins -= total;
        u.birds = u.birds || { yellow: 0, green: 0, red: 0, blue: 0 };
        u.birds[birdId] = (u.birds[birdId] || 0) + Number(qty);
        u.history = [{ title: `Bought ${qty}x ${birdId}`, delta: `-${total} 🪙`, time: new Date().toLocaleTimeString() }, ...(u.history || [])].slice(0, 20);
        await writePath(`bird_farm/users/${uid}`, u);
        break;
      }

      case "collect_eggs": {
        const amt = Math.floor(Number(payload.eggs || 0));
        if (amt > 0) {
          u.eggs += amt;
          u.basketEggs = 0;
          u.history = [{ title: "Collected eggs", delta: `+${amt} 🥚`, time: new Date().toLocaleTimeString() }, ...(u.history || [])].slice(0, 20);
          await writePath(`bird_farm/users/${uid}`, u);
        }
        break;
      }

      case "redeem_promo": {
        const code = String(payload.code || "").trim().toUpperCase();
        const item = dbState.promoCodes.find(p => p.code === code);
        if (!item || item.usesLeft <= 0) {
          return res.status(400).json({ ok: false, error: "Invalid or expired promo code." });
        }
        item.usesLeft -= 1;
        u.coins += Number(item.reward);
        u.history = [{ title: `Promo ${code}`, delta: `+${item.reward} 🪙`, time: new Date().toLocaleTimeString() }, ...(u.history || [])].slice(0, 20);
        await writePath("bird_farm/promoCodes", dbState.promoCodes);
        await writePath(`bird_farm/users/${uid}`, u);
        break;
      }

      case "complete_task": {
        const task = dbState.tasks.find(t => t.id === payload.taskId);
        if (!task) return res.status(404).json({ ok: false, error: "Task not found." });
        u.completedTasks = u.completedTasks || [];
        if (!u.completedTasks.includes(task.id)) {
          u.completedTasks.push(task.id);
          u.coins += Number(task.reward);
          u.history = [{ title: task.title, delta: `+${task.reward} 🪙`, time: new Date().toLocaleTimeString() }, ...(u.history || [])].slice(0, 20);
          await writePath(`bird_farm/users/${uid}`, u);
        }
        break;
      }

      case "withdraw": {
        const amount = Number(payload.amount || 0);
        const method = String(payload.method || "GRAM");
        const address = String(payload.address || "").trim();
        if (amount < 1000) return res.status(400).json({ ok: false, error: "Minimum withdraw is 1,000 eggs." });
        if (u.eggs < amount) return res.status(400).json({ ok: false, error: "Not enough eggs." });
        if (!address) return res.status(400).json({ ok: false, error: "Destination address required." });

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
        u.history = [{ title: `Withdraw ${method}`, delta: `-${amount} 🥚`, time: reqItem.time }, ...(u.history || [])].slice(0, 20);

        await writePath(`bird_farm/users/${uid}`, u);
        await writePath("bird_farm/withdrawals", dbState.withdrawals);

        await notifyAdmin(
          `💸 <b>New Withdraw Request</b>\n` +
          `• ID: <code>${reqItem.id}</code>\n` +
          `• User: <code>${uid}</code> (@${u.username})\n` +
          `• Amount: <b>${amount} Eggs</b> (${method})\n` +
          `• Address: <code>${address}</code>`
        );
        break;
      }

      case "admin_create_promo": {
        if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin only." });
        const code = String(payload.code || "").trim().toUpperCase() || ("BIRD_" + Math.random().toString(36).slice(2, 6).toUpperCase());
        const reward = Math.max(10, Number(payload.reward || 500));
        const usesLeft = Math.max(1, Number(payload.usesLeft || 20));
        dbState.promoCodes.unshift({ code, reward, usesLeft });
        await writePath("bird_farm/promoCodes", dbState.promoCodes);
        break;
      }

      case "admin_create_task": {
        if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin only." });
        const title = String(payload.title || "").trim();
        const url = String(payload.url || "https://t.me/telegram").trim();
        const reward = Math.max(10, Number(payload.reward || 150));
        if (!title) return res.status(400).json({ ok: false, error: "Task title required." });
        dbState.tasks.unshift({ id: "task_" + Date.now(), title, url, reward });
        await writePath("bird_farm/tasks", dbState.tasks);
        break;
      }

      case "admin_delete_task": {
        if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin only." });
        dbState.tasks = dbState.tasks.filter(t => t.id !== payload.taskId);
        await writePath("bird_farm/tasks", dbState.tasks);
        break;
      }

      case "admin_adjust_user": {
        if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin only." });
        const targetId = String(payload.targetUserId || "");
        const target = dbState.users[targetId];
        if (!target) return res.status(404).json({ ok: false, error: "Target user not found." });
        if (typeof payload.coinsDelta === "number") target.coins = Math.max(0, target.coins + payload.coinsDelta);
        if (typeof payload.eggsDelta === "number") target.eggs = Math.max(0, target.eggs + payload.eggsDelta);
        if (typeof payload.banned === "boolean") target.banned = payload.banned;
        await writePath(`bird_farm/users/${targetId}`, target);
        break;
      }

      case "admin_withdraw_status": {
        if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin only." });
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
      botUsername,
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
