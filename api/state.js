import { readPath, writePath } from "./_firebase.js";

const BOT_TOKEN = process.env.BOT_TOKEN || "9287124035:AAFGsuqIJaVD_fERThEwYBkF3Gaf2pmD6eY";
const ADMIN_ID = Number(process.env.ADMIN_ID || "5330848428");
const BOT_USERNAME = "Bd_Empier_Bot";
const PROMO_CHANNEL = "@G15Am";

const BIRD_RATES = { yellow: 12, green: 30, red: 80, blue: 240, eagle: 500 };
const EGG_TO_GRAM = 0.000008;
const MIN_GRAM_FOR_FREE = 1;
const MIN_EGGS_FOR_FREE_AFTER_FIRST = Math.ceil(MIN_GRAM_FOR_FREE / EGG_TO_GRAM); // 125,000 eggs
const MIN_EGGS_FOR_DEPOSITED = 14400;
const FIRST_WITHDRAW_MIN_EGGS = 14;
const DAILY_REWARDS = [30, 40, 50, 60, 70, 80, 100];
const SPONSOR_FEE_USDT = 2;
const USDT_BEP20_ADDR = "0x70F058D08130B62dDfB46C8163f905Bc8f73142D";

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

function getWithdrawMinEggs(u) {
  const count = Number(u.withdrawCount || 0);
  if (count === 0) return FIRST_WITHDRAW_MIN_EGGS;
  if (u.hasDeposited || Number(u.totalDepositedUsd || 0) > 0) {
    return MIN_EGGS_FOR_DEPOSITED;
  }
  return MIN_EGGS_FOR_FREE_AFTER_FIRST;
}

function syncBasket(u, now = Date.now()) {
  if (!u.birds) u.birds = { yellow: 0, green: 0, red: 0, blue: 0, eagle: 0 };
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
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [{ text: "📋 Copy code", copy_text: { text: code } }],
        [{ text: "🎁 Claim now in the game", url: `https://t.me/${BOT_USERNAME}` }]
      ]
    }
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
      { id: "dt_1", category: "daily", title: "Share Bird Farm with Friends", url: `https://t.me/${BOT_USERNAME}`, reward: 50 },
      { id: "dt_2", category: "daily", title: "Check in on Promo Channel (@G15Am)", url: "https://t.me/G15Am", reward: 30 },
      { id: "tk_1", category: "tasks", title: "Join Official Channel (@G15Am)", url: "https://t.me/G15Am", reward: 150 },
      { id: "tk_2", category: "tasks", title: "Promocode Channel Updates", url: "https://t.me/G15Am", reward: 250 }
    ];
    await writePath("bird_farm/tasks", tasks);
  } else {
    tasks = tasks.map(t => ({ ...t, category: t.category || "tasks" }));
  }

  let sponsoredTasks = await readPath("bird_farm/sponsoredTasks", null);
  if (!Array.isArray(sponsoredTasks)) {
    sponsoredTasks = [];
    await writePath("bird_farm/sponsoredTasks", sponsoredTasks);
  }

  let withdrawals = await readPath("bird_farm/withdrawals", null);
  if (!Array.isArray(withdrawals)) {
    withdrawals = [];
    await writePath("bird_farm/withdrawals", withdrawals);
  }

  let deposits = await readPath("bird_farm/deposits", null);
  if (!Array.isArray(deposits)) {
    deposits = [];
    await writePath("bird_farm/deposits", deposits);
  }

  let users = await readPath("bird_farm/users", null);
  if (!users || typeof users !== "object") {
    users = {};
    await writePath("bird_farm/users", users);
  }

  return { users, promoCodes, tasks, sponsoredTasks, withdrawals, deposits };
}

export default async function handler(req, res) {
  try {
    const now = Date.now();
    const dbState = await ensureBootstrapped();

    if (req.method === "GET") {
      const uid = String(req.query.userId || ADMIN_ID);
      const refId = String(req.query.referrerId || "").trim();
      const firstName = String(req.query.firstName || "Farmer").trim() || "Farmer";
      const rawUsername = String(req.query.username || "").replace(/^@/, "").trim();
      const photoUrl = String(req.query.photoUrl || "").trim();

      let changed = false;
      if (!dbState.users[uid]) {
        const validRef = refId && refId !== uid && dbState.users[refId] ? refId : null;
        dbState.users[uid] = defaultUser(uid, firstName, rawUsername || `user_${uid}`, photoUrl, validRef);
        changed = true;

        if (validRef) {
          const inviter = dbState.users[validRef];
          inviter.referrals = inviter.referrals || [];
          if (!inviter.referrals.some(r => r.id === uid)) {
            inviter.referrals.push({ id: uid, username: dbState.users[uid].username });
            inviter.coins += 250;
            inviter.history = [
              { title: `Referral @${dbState.users[uid].username}`, delta: "+250 🪙", time: new Date().toLocaleTimeString() },
              ...(inviter.history || [])
            ].slice(0, 25);
          }
        }
      } else {
        if (firstName && dbState.users[uid].firstName !== firstName) {
          dbState.users[uid].firstName = firstName;
          changed = true;
        }
        if (rawUsername && dbState.users[uid].username !== rawUsername) {
          dbState.users[uid].username = rawUsername;
          changed = true;
        }
        if (photoUrl && dbState.users[uid].photoUrl !== photoUrl) {
          dbState.users[uid].photoUrl = photoUrl;
          changed = true;
        }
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
        sponsoredTasks: dbState.sponsoredTasks,
        withdrawals: isAdmin
          ? dbState.withdrawals.filter(w => !w.adminDismissed)
          : dbState.withdrawals.filter(w => w.userId === uid),
        deposits: isAdmin
          ? dbState.deposits.filter(d => !d.adminDismissed)
          : dbState.deposits.filter(d => d.userId === uid),
        allUsers: isAdmin ? Object.values(dbState.users) : []
      });
    }

    if (req.method !== "POST") {
      return res.status(405).json({ error: "Method not allowed" });
    }

    const { action, userId, firstName, username, photoUrl, payload = {} } = req.body || {};
    const uid = String(userId || ADMIN_ID);
    const cleanUsername = String(username || "").replace(/^@/, "").trim();
    if (!dbState.users[uid]) {
      dbState.users[uid] = defaultUser(uid, firstName, cleanUsername || `user_${uid}`, photoUrl || "");
    }
    const u = dbState.users[uid];
    if (firstName) u.firstName = String(firstName).trim();
    if (cleanUsername) u.username = cleanUsername;
    if (photoUrl) u.photoUrl = String(photoUrl).trim();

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
        ].slice(0, 25);
        await writePath(`bird_farm/users/${uid}`, u);
        break;
      }

      case "claim_daily_login": {
        const oneDayMs = 24 * 60 * 60 * 1000;
        const twoDaysMs = 48 * 60 * 60 * 1000;
        const lastAt = Number(u.lastDailyLoginAt || 0);

        if (lastAt > 0 && now - lastAt < oneDayMs) {
          const remHours = Math.max(1, Math.ceil((oneDayMs - (now - lastAt)) / (60 * 60 * 1000)));
          return res.status(400).json({ ok: false, error: `Daily login already claimed. Next in ~${remHours}h.` });
        }

        let nextStreak = Number(u.dailyStreak || 0);
        if (lastAt === 0 || now - lastAt <= twoDaysMs) {
          nextStreak = (nextStreak % 7) + 1;
        } else {
          nextStreak = 1;
        }

        const reward = DAILY_REWARDS[nextStreak - 1] || 30;
        u.dailyStreak = nextStreak;
        u.lastDailyLoginAt = now;
        u.coins = (Number(u.coins) || 0) + reward;
        u.history = [
          { title: `Daily Login Day ${nextStreak}`, delta: `+${reward} 🪙`, time: new Date().toLocaleTimeString() },
          ...(u.history || [])
        ].slice(0, 25);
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
        u.birds = u.birds || { yellow: 0, green: 0, red: 0, blue: 0, eagle: 0 };
        u.birds[birdId] = (u.birds[birdId] || 0) + Number(qty);
        u.history = [
          { title: `Bought ${qty}x ${birdId}`, delta: `-${total} 🪙`, time: new Date().toLocaleTimeString() },
          ...(u.history || [])
        ].slice(0, 25);
        await writePath(`bird_farm/users/${uid}`, u);
        break;
      }

      case "collect_eggs": {
        const amt = Math.floor(Number(u.basketEggs || 0));
        if (amt <= 0) {
          return res.status(400).json({ ok: false, error: "Your mining ring has 0 eggs right now." });
        }
        u.eggs = (Number(u.eggs) || 0) + amt;
        u.basketEggs = Math.max(0, Number(u.basketEggs || 0) - amt);
        u.lastTick = now;
        u.history = [
          { title: "Collected eggs", delta: `+${amt} 🥚`, time: new Date().toLocaleTimeString() },
          ...(u.history || [])
        ].slice(0, 25);
        await writePath(`bird_farm/users/${uid}`, u);
        break;
      }

      case "reinvest_eggs": {
        const eggsAmt = Math.floor(Number(payload.eggs || 0));
        if (eggsAmt < 1000) {
          return res.status(400).json({ ok: false, error: "Minimum reinvest is 1,000 eggs." });
        }
        if ((Number(u.eggs) || 0) < eggsAmt) {
          return res.status(400).json({ ok: false, error: "Not enough eggs in your balance." });
        }
        const baseCoins = Math.floor(eggsAmt * 0.069);
        const bonusCoins = Math.floor(baseCoins * 0.2);
        const totalCoins = baseCoins + bonusCoins;

        u.eggs -= eggsAmt;
        u.coins = (Number(u.coins) || 0) + totalCoins;
        u.history = [
          { title: `Reinvest ${eggsAmt} eggs (+20%)`, delta: `+${totalCoins} 🪙`, time: new Date().toLocaleTimeString() },
          ...(u.history || [])
        ].slice(0, 25);
        await writePath(`bird_farm/users/${uid}`, u);
        break;
      }

      case "submit_deposit": {
        const coins = Math.max(10000, Number(payload.coins || 10000));
        const method = String(payload.method || "GRAM");
        const txHash = String(payload.txHash || "Pending TX").trim();
        const usdAmount = (coins / 10000).toFixed(2);

        const depItem = {
          id: "DEP_" + Date.now().toString().slice(-6),
          userId: uid,
          username: u.username,
          coins,
          usd: `$${usdAmount}`,
          method,
          txHash,
          status: "Pending",
          adminDismissed: false,
          time: new Date().toLocaleTimeString()
        };

        dbState.deposits.unshift(depItem);
        u.deposits = [depItem, ...(u.deposits || [])].slice(0, 20);
        u.history = [
          { title: `Deposit ${method} ($${usdAmount})`, delta: `+${coins} 🪙 (Pending)`, time: depItem.time },
          ...(u.history || [])
        ].slice(0, 25);

        await writePath("bird_farm/deposits", dbState.deposits);
        await writePath(`bird_farm/users/${uid}`, u);

        await notifyAdmin(
          `💳 <b>New Deposit Request (@${BOT_USERNAME})</b>\n` +
          `• ID: <code>${depItem.id}</code>\n` +
          `• User: <code>${uid}</code> (@${u.username})\n` +
          `• Package: <b>${coins.toLocaleString()} Coins</b> ($${usdAmount})\n` +
          `• Network: <b>${method}</b>\n` +
          `• Note/TX: <code>${txHash}</code>`
        );
        break;
      }

      case "admin_deposit_status": {
        if (!isAdmin) return res.status(403).json({ ok: false, error: "Admin permission required." });
        const dep = dbState.deposits.find(d => d.id === payload.depositId);
        if (!dep) return res.status(404).json({ ok: false, error: "Deposit request not found." });
        const nextStatus = payload.status || "Approved";
        const targetUsr = dbState.users[dep.userId];
        if (dep.status !== "Approved" && nextStatus === "Approved" && targetUsr) {
          const usdVal = Number(String(dep.usd || "$1").replace(/[^0-9.]/g, "")) || (Number(dep.coins || 10000) / 10000);
          targetUsr.coins = (Number(targetUsr.coins) || 0) + Number(dep.coins || 0);
          targetUsr.hasDeposited = true;
          targetUsr.totalDepositedUsd = Number(targetUsr.totalDepositedUsd || 0) + usdVal;
          targetUsr.history = [
            { title: `Deposit Approved (${dep.id})`, delta: `+${dep.coins} 🪙`, time: new Date().toLocaleTimeString() },
            ...(targetUsr.history || [])
          ].slice(0, 25);
          await writePath(`bird_farm/users/${dep.userId}`, targetUsr);
        }
        dep.status = nextStatus;
        dep.adminDismissed = true;
        await writePath("bird_farm/deposits", dbState.deposits);
        break;
      }

      case "redeem_promo": {
        const code = String(payload.code || "").trim().toUpperCase();
        u.redeemedPromoCodes = u.redeemedPromoCodes || [];
        if (u.redeemedPromoCodes.includes(code)) {
          return res.status(400).json({ ok: false, error: "You have already redeemed this promo code." });
        }

        const item = dbState.promoCodes.find(p => p.code === code);
        if (!item || item.usesLeft <= 0) {
          return res.status(400).json({ ok: false, error: "This promo code is invalid or already claimed out." });
        }

        item.usesLeft -= 1;
        u.redeemedPromoCodes.push(code);
        u.coins += Number(item.reward);
        u.history = [
          { title: `Promo ${code}`, delta: `+${item.reward} 🪙`, time: new Date().toLocaleTimeString() },
          ...(u.history || [])
        ].slice(0, 25);

        await writePath("bird_farm/promoCodes", dbState.promoCodes);
        await writePath(`bird_farm/users/${uid}`, u);
        break;
      }

      case "complete_task": {
        const task = dbState.tasks.find(t => t.id === payload.taskId);
        if (!task) return res.status(404).json({ ok: false, error: "Task could not be found." });
        const cat = task.category || "tasks";
        const oneDayMs = 24 * 60 * 60 * 1000;

        if (cat === "daily") {
          u.dailyTaskClaims = u.dailyTaskClaims || {};
          const lastClaim = Number(u.dailyTaskClaims[task.id] || 0);
          if (now - lastClaim < oneDayMs) {
            return res.status(400).json({ ok: false, error: "Daily task already claimed today. Resets every 24h." });
          }
          u.dailyTaskClaims[task.id] = now;
          u.coins += Number(task.reward);
          u.history = [
            { title: `[Daily] ${task.title}`, delta: `+${task.reward} 🪙`, time: new Date().toLocaleTimeString() },
            ...(u.history || [])
          ].slice(0, 25);
          await writePath(`bird_farm/users/${uid}`, u);
        } else {
          u.completedTasks = u.completedTasks || [];
          if (!u.completedTasks.includes(task.id)) {
            u.completedTasks.push(task.id);
            u.coins += Number(task.reward);
            u.history = [
              { title: task.title, delta: `+${task.reward} 🪙`, time: new Date().toLocaleTimeString() },
              ...(u.history || [])
            ].slice(0, 25);
            await writePath(`bird_farm/users/${uid}`, u);
          }
        }
        break;
      }

      case "create_sponsored_task": {
        const hasDep = Boolean(u.hasDeposited || Number(u.totalDepositedUsd || 0) > 0 || isAdmin);
        if (!hasDep) {
          return res.status(400).json({
            ok: false,
            error: "You need a deposit of $1 or 1 active referral to create a task."
          });
        }

        const title = String(payload.title || "").trim();
        const url = String(payload.url || "").trim();
        const txNote = String(payload.txHash || "").trim();

        if (!title || !url.startsWith("http")) {
          return res.status(400).json({ ok: false, error: "Please enter a valid title and link (https://...)." });
        }
        if (!txNote) {
          return res.status(400).json({
            ok: false,
            error: `Please pay ${SPONSOR_FEE_USDT} USDT (BEP20) and enter your TX hash / payment note.`
          });
        }

        const spTask = {
          id: "sp_" + Date.now(),
          ownerId: uid,
          ownerName: u.username || u.firstName,
          title,
          url,
          reward: 100,
          feeUsdt: SPONSOR_FEE_USDT,
          txHash: txNote,
          createdAt: new Date().toLocaleTimeString()
        };

        dbState.sponsoredTasks.unshift(spTask);
        u.history = [
          { title: `Sponsored: ${title} (${SPONSOR_FEE_USDT} USDT fee)`, delta: `-${SPONSOR_FEE_USDT} USDT`, time: spTask.createdAt },
          ...(u.history || [])
        ].slice(0, 25);

        await writePath("bird_farm/sponsoredTasks", dbState.sponsoredTasks);
        await writePath(`bird_farm/users/${uid}`, u);

        await notifyAdmin(
          `📢 <b>New Sponsored Task (@${BOT_USERNAME})</b>\n` +
          `• User: <code>${uid}</code> (@${u.username})\n` +
          `• Title: <b>${title}</b>\n` +
          `• URL: ${url}\n` +
          `• Fee: <b>${SPONSOR_FEE_USDT} USDT (BEP20)</b>\n` +
          `• TX/Note: <code>${txNote}</code>`
        );
        break;
      }

      case "claim_sponsored_task": {
        const sp = dbState.sponsoredTasks.find(s => s.id === payload.taskId);
        if (!sp) return res.status(404).json({ ok: false, error: "Sponsored task not found." });
        u.completedTasks = u.completedTasks || [];
        if (!u.completedTasks.includes(sp.id)) {
          u.completedTasks.push(sp.id);
          u.coins += Number(sp.reward || 100);
          u.history = [
            { title: `[Sponsored] ${sp.title}`, delta: `+${sp.reward || 100} 🪙`, time: new Date().toLocaleTimeString() },
            ...(u.history || [])
          ].slice(0, 25);
          await writePath(`bird_farm/users/${uid}`, u);
        }
        break;
      }

      case "withdraw": {
        const amount = Math.floor(Number(payload.amount || 0));
        const method = String(payload.method || "GRAM");
        const address = String(payload.address || "").trim();
        const minReq = getWithdrawMinEggs(u);
        const isFirstWithdraw = (Number(u.withdrawCount) || 0) === 0;
        const isDepositedUser = Boolean(u.hasDeposited || Number(u.totalDepositedUsd || 0) > 0);

        if (amount < minReq) {
          if (isFirstWithdraw) {
            return res.status(400).json({ ok: false, error: "First withdrawal minimum is 14 eggs." });
          }
          if (isDepositedUser) {
            return res.status(400).json({ ok: false, error: "Minimum withdrawal for deposited users is 14,400 eggs." });
          }
          return res.status(400).json({
            ok: false,
            error: `Free users must reach 1 GRAM (${MIN_EGGS_FOR_FREE_AFTER_FIRST.toLocaleString()} eggs) to withdraw.`
          });
        }

        if (u.eggs < amount) {
          return res.status(400).json({ ok: false, error: "Not enough eggs in your balance." });
        }
        if (!address) {
          return res.status(400).json({ ok: false, error: "Please enter a valid wallet address or @username." });
        }

        const feeEggs = Math.max(0, Math.round(amount * 0.05));
        const netEggs = Math.max(0, amount - feeEggs);
        const gramAmount = Number((netEggs * EGG_TO_GRAM).toFixed(6));

        u.eggs -= amount;
        u.withdrawCount = (Number(u.withdrawCount) || 0) + 1;

        const reqItem = {
          id: "WD_" + Date.now().toString().slice(-6),
          userId: uid,
          username: u.username,
          amount,
          feeEggs,
          netEggs,
          gramAmount,
          method,
          address,
          status: "Pending",
          adminDismissed: false,
          time: new Date().toLocaleTimeString()
        };
        dbState.withdrawals.unshift(reqItem);
        u.history = [
          { title: `Withdraw ${gramAmount} GRAM (${method})`, delta: `-${amount} 🥚`, time: reqItem.time },
          ...(u.history || [])
        ].slice(0, 25);

        await writePath(`bird_farm/users/${uid}`, u);
        await writePath("bird_farm/withdrawals", dbState.withdrawals);

        await notifyAdmin(
          `💸 <b>New Withdraw Request (@${BOT_USERNAME})</b>\n` +
          `• ID: <code>${reqItem.id}</code>\n` +
          `• User: <code>${uid}</code> (@${u.username})\n` +
          `• Amount: <b>${amount} Eggs</b> (Fee 5%: -${feeEggs} 🥚)\n` +
          `• Receive: <b>${gramAmount} GRAM</b> (${method})\n` +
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
        const category = payload.category === "daily" ? "daily" : "tasks";
        if (!title) return res.status(400).json({ ok: false, error: "Task title is required." });
        dbState.tasks.unshift({ id: "task_" + Date.now(), category, title, url, reward });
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
        wd.adminDismissed = true;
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
      usdtAddress: USDT_BEP20_ADDR,
      channelPosted,
      user: dbState.users[uid],
      promoCodes: dbState.promoCodes,
      tasks: dbState.tasks,
      sponsoredTasks: dbState.sponsoredTasks,
      withdrawals: isAdmin
        ? dbState.withdrawals.filter(w => !w.adminDismissed)
        : dbState.withdrawals.filter(w => w.userId === uid),
      deposits: isAdmin
        ? dbState.deposits.filter(d => !d.adminDismissed)
        : dbState.deposits.filter(d => d.userId === uid),
      allUsers: isAdmin ? Object.values(dbState.users) : []
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
