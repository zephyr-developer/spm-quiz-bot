/**
 * Zero-Cost Multi-Bot Telegram SPM Paper 1 Quiz Bot
 * Runtime: Cloudflare Workers + Cloudflare D1
 *
 * Webhook routes (all served by this ONE Worker):
 *   - /bot/master  (or /) -> @spmboosterbot      (Master hub linking to subject bots)
 *   - /bot/bio            -> @bio_spmboosterbot  (Biology quizzes + admin upload)
 *   - /bot/phy            -> @phy_spmboosterbot  (Physics quizzes + admin upload)
 *   - /bot/sej            -> @sej_spmboosterbot  (Sejarah quizzes + admin upload)
 *
 * Required Wrangler Secrets (`npx wrangler secret put <NAME>`):
 *   - TELEGRAM_BOT_TOKEN        (@spmboosterbot master token)
 *   - BIO_BOT_TOKEN             (@bio_spmboosterbot token)
 *   - PHY_BOT_TOKEN             (@phy_spmboosterbot token)
 *   - SEJ_BOT_TOKEN             (@sej_spmboosterbot token)
 *   - TELEGRAM_WEBHOOK_SECRET   (your webhook secret password)
 *   - ADMIN_USER_ID             (comma-separated admin Telegram IDs)
 *   - GITHUB_TOKEN              (GitHub fine-grained token)
 */

const BOT_CONFIGS = {
  master: {
    key: "master",
    subject: null,
    tokenSecret: "TELEGRAM_BOT_TOKEN",
    username: "spmboosterbot",
  },
  bio: {
    key: "bio",
    subject: "Biology",
    tokenSecret: "BIO_BOT_TOKEN",
    username: "bio_spmboosterbot",
  },
  phy: {
    key: "phy",
    subject: "Physics",
    tokenSecret: "PHY_BOT_TOKEN",
    username: "phy_spmboosterbot",
  },
  sej: {
    key: "sej",
    subject: "Sejarah",
    tokenSecret: "SEJ_BOT_TOKEN",
    username: "sej_spmboosterbot",
  },
};

// Buttons displayed on the @spmboosterbot Master Hub
const MASTER_SUBJECT_LINKS = [
  { label: "Biology", url: "https://t.me/bio_spmboosterbot?start=quiz" },
  { label: "Physics", url: "https://t.me/phy_spmboosterbot?start=quiz" },
  { label: "Sejarah", url: "https://t.me/sej_spmboosterbot?start=quiz" },
];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "GET") {
      return new Response("SPM Booster Multi-Bot is running.", { status: 200 });
    }
    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    if (env.TELEGRAM_WEBHOOK_SECRET) {
      const headerSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
      if (headerSecret !== env.TELEGRAM_WEBHOOK_SECRET) {
        return new Response("Unauthorized", { status: 401 });
      }
    }

    // Resolve which bot received this webhook
    const match = url.pathname.match(/^\/bot\/([a-z0-9_-]+)\/?$/i);
    const botKey = match ? match[1].toLowerCase() : "master";
    const botCfg = BOT_CONFIGS[botKey];
    if (!botCfg) {
      return new Response("Unknown bot route", { status: 404 });
    }

    const token = env[botCfg.tokenSecret];
    if (!token) {
      console.error(`Missing secret ${botCfg.tokenSecret} for bot ${botKey}`);
      return new Response("Bot token not configured", { status: 500 });
    }

    const ctx = { env, bot: botCfg, token };

    let update;
    try {
      update = await request.json();
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }

    try {
      if (update.callback_query) {
        await handleCallback(update.callback_query, ctx);
      } else if (update.message) {
        await handleMessage(update.message, ctx);
      }
    } catch (err) {
      console.error(`[${botKey}] Update error:`, err);
    }

    return new Response("OK", { status: 200 });
  },
};

function isAdmin(userId, env) {
  if (!env.ADMIN_USER_ID || !userId) return false;
  const admins = String(env.ADMIN_USER_ID)
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  return admins.includes(String(userId));
}

async function tg(ctx, method, payload) {
  const res = await fetch(
    `https://api.telegram.org/bot${ctx.token}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  const data = await res.json();
  if (!data.ok) {
    console.error(`[${ctx.bot.key}] Telegram ${method} error:`, JSON.stringify(data));
  }
  return data;
}

function chunkButtons(buttons, cols = 2) {
  const rows = [];
  for (let i = 0; i < buttons.length; i += cols) {
    rows.push(buttons.slice(i, i + cols));
  }
  return rows;
}

// ---------- MESSAGE HANDLER ----------

async function handleMessage(msg, ctx) {
  const { env, bot } = ctx;
  const chatId = msg.chat.id;
  const userId = msg.from?.id;
  const text = (msg.text || "").trim();

  if (text === "/myid") {
    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: `Your Telegram User ID is: ${userId}`,
    });
    return;
  }

  // MASTER HUB BOT (@spmboosterbot)
  if (!bot.subject) {
    if (text.startsWith("/start") || text === "/quiz") {
      await sendMasterHub(chatId, ctx);
      return;
    }
    await sendMasterHub(chatId, ctx);
    return;
  }

  // SUBJECT BOT (@bio_spmboosterbot, @phy_spmboosterbot, @sej_spmboosterbot)
  if (text.startsWith("/start") || text === "/quiz") {
    await sendYearMenu(chatId, null, ctx);
    return;
  }

  // ----- ADMIN COMMANDS (inside Subject Bot) -----
  if (text.startsWith("/add")) {
    if (!isAdmin(userId, env)) {
      await tg(ctx, "sendMessage", { chat_id: chatId, text: "Admin only." });
      return;
    }
    // Supports either:
    //   /add 2026 Perak
    //   /add 2026 Model Set 1
    //   /add Biology 2026 Perak  (optional subject prefix also accepted)
    const parts = text.split(/\s+/).slice(1);
    if (parts.length >= 3 && !/^\d{4}$/.test(parts[0]) && /^\d{4}$/.test(parts[1])) {
      parts.shift(); // strip redundant subject name
    }

    if (parts.length < 2 || !/^\d{4}$/.test(parts[0])) {
      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: `Usage in ${bot.subject} bot:\n/add <Year> <State or Model Set>\nExamples:\n/add 2026 Perak\n/add 2026 Model Set 1`,
      });
      return;
    }

    const year = parseInt(parts[0], 10);
    const state = parts.slice(1).join(" ");

    await env.DB.prepare(
      `INSERT INTO admin_uploads (user_id, subject, year, state, question_pdf_file_id, updated_at)
       VALUES (?, ?, ?, ?, NULL, CURRENT_TIMESTAMP)
       ON CONFLICT(user_id) DO UPDATE SET
         subject = excluded.subject,
         year = excluded.year,
         state = excluded.state,
         question_pdf_file_id = NULL,
         updated_at = CURRENT_TIMESTAMP`
    )
      .bind(userId, bot.subject, year, state)
      .run();

    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: `Ready to add: ${bot.subject} ${year} (${state}).\n\nStep 1/2: Upload the Question Paper PDF now (under 20 MB).`,
    });
    return;
  }

  if (text === "/cancel" && isAdmin(userId, env)) {
    await env.DB.prepare("DELETE FROM admin_uploads WHERE user_id = ?")
      .bind(userId)
      .run();
    await tg(ctx, "sendMessage", { chat_id: chatId, text: "Upload cancelled." });
    return;
  }

  if (text === "/drafts" && isAdmin(userId, env)) {
    const { results } = await env.DB.prepare(
      `SELECT p.id, p.subject, p.year, p.state, COUNT(q.id) AS q_count
       FROM papers p
       LEFT JOIN questions q ON q.paper_id = p.id
       WHERE p.status = 'draft' AND p.subject = ?
       GROUP BY p.id
       ORDER BY p.id DESC`
    )
      .bind(bot.subject)
      .all();

    if (!results.length) {
      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: `No draft ${bot.subject} papers.`,
      });
      return;
    }

    const lines = results.map(
      (r) => `#${r.id} — ${r.subject} ${r.year} ${r.state} (${r.q_count} Qs)`
    );
    const buttons = results.map((r) => [
      { text: `Preview #${r.id} Q1`, callback_data: `q:${r.id}:1` },
      { text: `Publish #${r.id}`, callback_data: `pub:${r.id}` },
      { text: `Delete #${r.id}`, callback_data: `del:${r.id}` },
    ]);

    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: `${bot.subject} Draft Papers:\n${lines.join("\n")}`,
      reply_markup: { inline_keyboard: buttons },
    });
    return;
  }

  if (text.startsWith("/publish ") && isAdmin(userId, env)) {
    const paperId = parseInt(text.split(/\s+/)[1], 10);
    await publishPaper(chatId, paperId, ctx);
    return;
  }

  if (text.startsWith("/delete ") && isAdmin(userId, env)) {
    const paperId = parseInt(text.split(/\s+/)[1], 10);
    await deletePaper(chatId, paperId, ctx);
    return;
  }

  // ----- ADMIN PDF UPLOAD FLOW -----
  if (msg.document && isAdmin(userId, env)) {
    const session = await env.DB.prepare(
      "SELECT * FROM admin_uploads WHERE user_id = ? AND subject = ?"
    )
      .bind(userId, bot.subject)
      .first();

    if (!session) {
      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: `Start with /add <Year> <State or Model Set> inside this ${bot.subject} bot first.`,
      });
      return;
    }

    const fileName = (msg.document.file_name || "").toLowerCase();
    const fileSize = msg.document.file_size || 0;
    if (!fileName.endsWith(".pdf")) {
      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: "Please upload a PDF file.",
      });
      return;
    }
    if (fileSize > 20 * 1024 * 1024) {
      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: "This PDF is over Telegram's 20 MB bot limit. Please compress it under 20 MB and send again.",
      });
      return;
    }

    if (!session.question_pdf_file_id) {
      await env.DB.prepare(
        "UPDATE admin_uploads SET question_pdf_file_id = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?"
      )
        .bind(msg.document.file_id, userId)
        .run();

      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: "Got the Question Paper PDF!\n\nStep 2/2: Now upload the Skema (Answer Key) PDF.",
      });
      return;
    }

    const skemaFileId = msg.document.file_id;
    await env.DB.prepare("DELETE FROM admin_uploads WHERE user_id = ?")
      .bind(userId)
      .run();

    const ok = await triggerGitHubWorkflow(env, {
      bot_key: bot.key,
      subject: session.subject,
      year: session.year,
      state: session.state,
      question_file_id: session.question_pdf_file_id,
      skema_file_id: skemaFileId,
      admin_chat_id: chatId,
    });

    if (ok) {
      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: `Processing ${session.subject} ${session.year} (${session.state}) in GitHub Actions...\nI will message you here once it's ready as a draft.`,
      });
    } else {
      await tg(ctx, "sendMessage", {
        chat_id: chatId,
        text: "Failed to trigger GitHub Actions. Check GITHUB_REPO and GITHUB_TOKEN secrets.",
      });
    }
  }
}

async function triggerGitHubWorkflow(env, payload) {
  const res = await fetch(
    `https://api.github.com/repos/${env.GITHUB_REPO}/dispatches`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "spm-quiz-bot",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        event_type: "process_paper",
        client_payload: payload,
      }),
    }
  );
  if (!res.ok) {
    console.error("GitHub dispatch failed:", res.status, await res.text());
    return false;
  }
  return true;
}

// ---------- CALLBACK HANDLER ----------

async function handleCallback(cb, ctx) {
  const { env } = ctx;
  const chatId = cb.message.chat.id;
  const msgId = cb.message.message_id;
  const userId = cb.from.id;
  const data = cb.data || "";

  await tg(ctx, "answerCallbackQuery", { callback_query_id: cb.id });

  if (data === "years") {
    await sendYearMenu(chatId, msgId, ctx);
    return;
  }

  if (data.startsWith("yr:")) {
    const year = parseInt(data.slice(3), 10);
    await sendStateMenu(chatId, msgId, year, ctx);
    return;
  }

  if (data.startsWith("paper:")) {
    const paperId = parseInt(data.slice(6), 10);
    await sendPaperIntro(chatId, msgId, paperId, ctx);
    return;
  }

  if (data.startsWith("q:")) {
    const [, paperIdStr, qNumStr] = data.split(":");
    await sendQuestion(chatId, parseInt(paperIdStr, 10), parseInt(qNumStr, 10), ctx);
    return;
  }

  if (data.startsWith("pub:") && isAdmin(userId, env)) {
    const paperId = parseInt(data.slice(4), 10);
    await publishPaper(chatId, paperId, ctx);
    return;
  }

  if (data.startsWith("del:") && isAdmin(userId, env)) {
    const paperId = parseInt(data.slice(4), 10);
    await deletePaper(chatId, paperId, ctx);
    return;
  }
}

// ---------- MENUS & QUIZ DELIVERY ----------

async function sendMasterHub(chatId, ctx) {
  const buttons = MASTER_SUBJECT_LINKS.map((s) => [
    { text: `${s.label} Quiz Bot`, url: s.url },
  ]);

  await tg(ctx, "sendMessage", {
    chat_id: chatId,
    text: "Welcome to SPM Booster!\n\nChoose your subject bot below to start practising Paper 1 Trial & Model Set quizzes:",
    reply_markup: { inline_keyboard: buttons },
  });
}

async function sendYearMenu(chatId, editMsgId, ctx) {
  const { env, bot } = ctx;
  const { results } = await env.DB.prepare(
    "SELECT DISTINCT year FROM papers WHERE status = 'published' AND subject = ? ORDER BY year DESC"
  )
    .bind(bot.subject)
    .all();

  const text = results.length
    ? `${bot.subject} Paper 1 — Choose Year:`
    : `No published ${bot.subject} quizzes yet. Check back soon!`;

  const buttons = chunkButtons(
    results.map((r) => ({
      text: String(r.year),
      callback_data: `yr:${r.year}`,
    })),
    3
  );
  buttons.push([
    { text: "Switch Subject (@spmboosterbot)", url: "https://t.me/spmboosterbot?start=hub" },
  ]);

  const method = editMsgId ? "editMessageText" : "sendMessage";
  const payload = {
    chat_id: chatId,
    text,
    reply_markup: { inline_keyboard: buttons },
  };
  if (editMsgId) payload.message_id = editMsgId;
  await tg(ctx, method, payload);
}

async function sendStateMenu(chatId, editMsgId, year, ctx) {
  const { env, bot } = ctx;
  const { results } = await env.DB.prepare(
    "SELECT id, state FROM papers WHERE status = 'published' AND subject = ? AND year = ? ORDER BY state ASC"
  )
    .bind(bot.subject, year)
    .all();

  const buttons = chunkButtons(
    results.map((r) => ({
      text: r.state,
      callback_data: `paper:${r.id}`,
    })),
    2
  );
  buttons.push([{ text: "Back to Years", callback_data: "years" }]);

  await tg(ctx, "editMessageText", {
    chat_id: chatId,
    message_id: editMsgId,
    text: `${bot.subject} ${year} — Choose State / Set:`,
    reply_markup: { inline_keyboard: buttons },
  });
}

async function sendPaperIntro(chatId, editMsgId, paperId, ctx) {
  const { env } = ctx;
  const paper = await env.DB.prepare(
    `SELECT p.id, p.subject, p.year, p.state, COUNT(q.id) AS total, MIN(q.q_num) AS first_q
     FROM papers p
     LEFT JOIN questions q ON q.paper_id = p.id
     WHERE p.id = ?
     GROUP BY p.id`
  )
    .bind(paperId)
    .first();

  if (!paper || !paper.total) {
    await tg(ctx, "editMessageText", {
      chat_id: chatId,
      message_id: editMsgId,
      text: "This paper has no questions yet.",
      reply_markup: {
        inline_keyboard: [[{ text: "Back to Years", callback_data: "years" }]],
      },
    });
    return;
  }

  const jumpRow = [];
  for (let start = 1; start <= paper.total; start += 10) {
    jumpRow.push({ text: `Q${start}`, callback_data: `q:${paper.id}:${start}` });
  }

  await tg(ctx, "editMessageText", {
    chat_id: chatId,
    message_id: editMsgId,
    text: `${paper.subject} • ${paper.year} • ${paper.state}\nTotal Questions: ${paper.total}\n\nTap Start to begin:`,
    reply_markup: {
      inline_keyboard: [
        [{ text: `Start Question ${paper.first_q}`, callback_data: `q:${paper.id}:${paper.first_q}` }],
        jumpRow,
        [{ text: "Back to States / Sets", callback_data: `yr:${paper.year}` }],
      ],
    },
  });
}

async function sendQuestion(chatId, paperId, qNum, ctx) {
  const { env } = ctx;
  const q = await env.DB.prepare(
    "SELECT q_num, file_id, correct_option, explanation FROM questions WHERE paper_id = ? AND q_num = ?"
  )
    .bind(paperId, qNum)
    .first();

  if (!q) {
    await tg(ctx, "sendMessage", {
      chat_id: chatId,
      text: "End of paper! Great job.",
      reply_markup: {
        inline_keyboard: [[{ text: "Choose Another Paper", callback_data: "years" }]],
      },
    });
    return;
  }

  const prevRow = await env.DB.prepare(
    "SELECT MAX(q_num) AS prev_q FROM questions WHERE paper_id = ? AND q_num < ?"
  )
    .bind(paperId, qNum)
    .first();

  const nextRow = await env.DB.prepare(
    "SELECT MIN(q_num) AS next_q FROM questions WHERE paper_id = ? AND q_num > ?"
  )
    .bind(paperId, qNum)
    .first();

  await tg(ctx, "sendPhoto", {
    chat_id: chatId,
    photo: q.file_id,
    caption: String(q.q_num),
  });

  const navRow = [];
  if (prevRow?.prev_q) {
    navRow.push({ text: `Prev (Q${prevRow.prev_q})`, callback_data: `q:${paperId}:${prevRow.prev_q}` });
  }
  if (nextRow?.next_q) {
    navRow.push({ text: `Next (Q${nextRow.next_q})`, callback_data: `q:${paperId}:${nextRow.next_q}` });
  } else {
    navRow.push({ text: "Finish", callback_data: "years" });
  }

  const pollPayload = {
    chat_id: chatId,
    question: String(q.q_num),
    options: ["A", "B", "C", "D"],
    is_anonymous: true,
    type: "quiz",
    correct_option_id: q.correct_option,
    reply_markup: {
      inline_keyboard: [
        navRow,
        [{ text: "All Papers", callback_data: "years" }],
      ],
    },
  };

  if (q.explanation) {
    pollPayload.explanation = q.explanation.slice(0, 200);
  }

  await tg(ctx, "sendPoll", pollPayload);
}

// ---------- ADMIN HELPERS ----------

async function publishPaper(chatId, paperId, ctx) {
  await ctx.env.DB.prepare("UPDATE papers SET status = 'published' WHERE id = ?")
    .bind(paperId)
    .run();
  await tg(ctx, "sendMessage", {
    chat_id: chatId,
    text: `Paper #${paperId} is now PUBLISHED and live on @${ctx.bot.username}!`,
  });
}

async function deletePaper(chatId, paperId, ctx) {
  await ctx.env.DB.prepare("DELETE FROM questions WHERE paper_id = ?")
    .bind(paperId)
    .run();
  await ctx.env.DB.prepare("DELETE FROM papers WHERE id = ?")
    .bind(paperId)
    .run();
  await tg(ctx, "sendMessage", {
    chat_id: chatId,
    text: `Paper #${paperId} deleted.`,
  });
}
