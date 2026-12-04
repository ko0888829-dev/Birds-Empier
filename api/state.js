const BOT_TOKEN = process.env.BOT_TOKEN || "9287124035:AAFGsuqIJaVD_fERThEwYBkF3Gaf2pmD6eY";
const ADMIN_ID = Number(process.env.ADMIN_ID || "5330848428");

const globalStore = globalThis.__BIRD_FARM_STORE__ || {
  users: {},
  promoCodes: [
    { code: "WELCOME1000", reward: 1000, usesLeft: 100 }
  ],
  tasks: [
    { id: "task_1", title: "Join Official Channel", url: "https://t.me/telegram", reward: 250 },
    { id: "task_2", title: "Share Mini App with Friends", url: "https://t.me/telegram", reward: 150 }
  ],
  withdrawals: []
};
globalThis.__BIRD_FARM_STORE__ = globalStore;

function createDefaultUser(id, firstName = "Farmer", username = "player") {
  return {
    id: String(id),
    firstName,
    username,
    coins: 0,
    welcomeClaimed: false,
    eggs: 0,
    basketEggs: 0,
    basketHours: 8,
    basketUpgradeCost: 10000,
    birds: { yellow: 0, green: 0, red: 0, blue: 0 },
    completedTasks: [],
    banned: false,
    history: []
  };
}

async function notifyAdmin(text) {
  try {
    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: ADMIN_ID,
        text,
        parse_mode: "HTML"
      })
    });
  } catch (_) {}
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    const userId = String(req.query.userId || "5330848428");
    if (!globalStore.users[userId]) {
      globalStore.users[userId] = createDefaultUser(userId);
    }
    const isAdmin = Number(userId) === ADMIN_ID;
    return res.status(200).json({
      ok: true,
      user: globalStore.users[userId],
      promoCodes: globalStore.promoCodes,
      tasks: globalStore.tasks,
      withdrawals: isAdmin ? globalStore.withdrawals : globalStore.withdrawals.filter(w => w.userId === userId),
      allUsers: isAdmin ? Object.values(globalStore.users) : []
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { action, userId, firstName, username, payload = {} } = req.body || {};
  const uid = String(userId || "5330848428");
  if (!globalStore.users[uid]) {
    globalStore.users[uid] = createDefaultUser(uid, firstName, username);
  }
  const u = globalStore.users[uid];

  if (u.banned && action !== "admin_unban_user") {
    return res.status(403).json({ ok: false, error: "Account is banned by Admin." });
  }

  const isAdmin = Number(uid) === ADMIN_ID;

  switch (action) {
    case "sync_user": {
      if (firstName) u.firstName = firstName;
      if (username) u.username = username;
      break;
    }

    case "claim_welcome": {
      if (u.welcomeClaimed) {
        return res.status(400).json({ ok: false, error: "Welcome bonus already claimed." });
      }
      u.welcomeClaimed = true;
      u.coins += 1000;
      u.history.unshift({ title: "Welcome Bonus", delta: "+1 000 🪙", time: new Date().toLocaleTimeString() });
      break;
    }

    case "buy_bird": {
      const { birdId, qty = 1, cost = 1000 } = payload;
      const total = Number(cost) * Number(qty);
      if (u.coins < total) {
        return res.status(400).json({ ok: false, error: "Not enough coins." });
      }
      u.coins -= total;
      u.birds[birdId] = (u.birds[birdId] || 0) + Number(qty);
      u.history.unshift({ title: `Bought ${qty}x ${birdId}`, delta: `-${total} 🪙`, time: new Date().toLocaleTimeString() });
      break;
    }

    case "collect_eggs": {
      const amt = Math.floor(Number(payload.eggs || 0));
      if (amt <= 0) break;
      u.eggs += amt;
      u.basketEggs = 0;
      u.history.unshift({ title: "Collected eggs", delta: `+${amt} 🥚`, time: new Date().toLocaleTimeString() });
      break;
    }

    case "redeem_promo": {
      const code = String(payload.code || "").trim().toUpperCase();
      const item = globalStore.promoCodes.find(p => p.code === code);
      if (!item || item.usesLeft <= 0) {
        return res.status(400).json({ ok: false, error: "Invalid or expired promo code." });
      }
      item.usesLeft -= 1;
      u.coins += Number(item.reward);
      u.history.unshift({ title: `Promo ${code}`, delta: `+${item.reward} 🪙`, time: new Date().toLocaleTimeString() });
      break;
    }

    case "complete_task": {
      const task = globalStore.tasks.find(t => t.id === payload.taskId);
      if (!task) return res.status(404).json({ ok: false, error: "Task not found." });
      if (!u.completedTasks.includes(task.id)) {
        u.completedTasks.push(task.id);
        u.coins += Number(task.reward);
        u.history.unshift({ title: task.title, delta: `+${task.reward} 🪙`, time: new Date().toLocaleTimeString() });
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
      globalStore.withdrawals.unshift(reqItem);
      u.history.unshift({ title: `Withdraw ${method}`, delta: `-${amount} 🥚`, time: reqItem.time });

      await notifyAdmin(
        `💸 <b>New Withdraw Request</b>\n` +
        `• ID: <code>${reqItem.id}</code>\n` +
        `• User: <code>${uid}</code> (@${u.username})\n` +
        `• Amount: <b>${amount} Eggs</b> (${method})\n` +
        `• Address: <code>${address}</code>`
      );
      break;
    }

    // ADMIN PANEL ACTIONS
    case "admin_create_promo": {
      if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin only." });
      const code = String(payload.code || "").trim().toUpperCase() || ("PROMO_" + Math.random().toString(36).slice(2, 6).toUpperCase());
      const reward = Math.max(10, Number(payload.reward || 500));
      const usesLeft = Math.max(1, Number(payload.usesLeft || 20));
      globalStore.promoCodes.unshift({ code, reward, usesLeft });
      break;
    }

    case "admin_create_task": {
      if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin only." });
      const title = String(payload.title || "").trim();
      const url = String(payload.url || "https://t.me/telegram").trim();
      const reward = Math.max(10, Number(payload.reward || 100));
      if (!title) return res.status(400).json({ ok: false, error: "Task title required." });
      globalStore.tasks.unshift({ id: "task_" + Date.now(), title, url, reward });
      break;
    }

    case "admin_delete_task": {
      if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin only." });
      globalStore.tasks = globalStore.tasks.filter(t => t.id !== payload.taskId);
      break;
    }

    case "admin_adjust_user": {
      if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin only." });
      const target = globalStore.users[String(payload.targetUserId)];
      if (!target) return res.status(404).json({ ok: false, error: "Target user not found." });
      if (typeof payload.coinsDelta === "number") target.coins = Math.max(0, target.coins + payload.coinsDelta);
      if (typeof payload.eggsDelta === "number") target.eggs = Math.max(0, target.eggs + payload.eggsDelta);
      if (typeof payload.banned === "boolean") target.banned = payload.banned;
      break;
    }

    case "admin_withdraw_status": {
      if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin only." });
      const wd = globalStore.withdrawals.find(w => w.id === payload.withdrawId);
      if (!wd) return res.status(404).json({ ok: false, error: "Withdraw request not found." });
      wd.status = payload.status || "Approved";
      if (wd.status === "Rejected" && globalStore.users[wd.userId]) {
        globalStore.users[wd.userId].eggs += wd.amount;
      }
      break;
    }

    default:
      return res.status(400).json({ ok: false, error: "Unknown action." });
  }

  return res.status(200).json({
    ok: true,
    user: u,
    promoCodes: globalStore.promoCodes,
    tasks: globalStore.tasks,
    withdrawals: isAdmin ? globalStore.withdrawals : globalStore.withdrawals.filter(w => w.userId === uid),
    allUsers: isAdmin ? Object.values(globalStore.users) : []
  });
}
