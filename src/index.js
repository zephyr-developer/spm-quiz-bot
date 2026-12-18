/**
 * Zero-Cost Telegram SPM Paper 1 Quiz Bot
 * Runtime: Cloudflare Workers + Cloudflare D1
 *
 * Required Wrangler Secrets (set via `npx wrangler secret put <NAME>`):
 *   - TELEGRAM_BOT_TOKEN
 *   - TELEGRAM_WEBHOOK_SECRET   (any random string you pick)
 *   - ADMIN_USER_ID             (your numeric Telegram user ID from /myid)
 *   - GITHUB_TOKEN              (fine-grained PAT with Actions/Contents write)
 */

export default {
  async fetch(request, env) {
    if (request.method === "GET") {
      return new Response("SPM Quiz Bot is running.", { status: 200 });
    }
    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    // Verify Telegram webhook secret if configured
    if (env.TELEGRAM_WEBHOOK_SECRET) {
      const headerSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
      if (headerSecret !== env.TELEGRAM_WEBHOOK_SECRET) {
        return new Response("Unauthorized", { status: 401 });
      }
    }

    let update;
    try {
      update = await request.json();
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }

    try {
      if (update.callback_query) {
        await handleCallback(update.callback_query, env);
      } else if (update.message) {
        await handleMessage(update.message, env);
      }
    } catch (err) {
      console.error("Update error:", err);
    }

    // Always return 200 so Telegram does not retry endlessly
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

async function tg(env, method, payload) {
  const res = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  const data = await res.json();
  if (!data.ok) {
    console.error(`Telegram API ${method} error:`, JSON.stringify(data));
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

async function handleMessage(msg, env) {
  const chatId = msg.chat.id;
  const userId = msg.from?.id;
  const text = (msg.text || "").trim();

  if (text === "/myid") {
    await tg(env, "sendMessage", {
      chat_id: chatId,
      text: `Your Telegram User ID is: ${userId}`,
    });
    return;
  }

  if (text === "/start" || text === "/quiz") {
    await sendSubjectMenu(chatId, null, env);
    return;
  }

  // ----- ADMIN COMMANDS -----
  if (text.startsWith("/add")) {
    if (!isAdmin(userId, env)) {
      await tg(env, "sendMessage", { chat_id: chatId, text: "Admin only." });
      return;
    }
    // Usage: /add Biology 2025 Perak
    const parts = text.split(/\s+/);
    if (parts.length < 4) {
      await tg(env, "sendMessage", {
        chat_id: chatId,
        text: "Usage: /add <Subject> <Year> <State>\nExample: /add Biology 2025 Perak",
      });
      return;
    }
    const subject = parts[1];
    const year = parseInt(parts[2], 10);
    const state = parts.slice(3).join(" ");
    if (Number.isNaN(year) || year < 2000 || year > 2100) {
      await tg(env, "sendMessage", {
        chat_id: chatId,
        text: "Invalid year. Example: /add Biology 2025 Perak",
      });
      return;
    }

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
      .bind(userId, subject, year, state)
      .run();

    await tg(env, "sendMessage", {
      chat_id: chatId,
      text: `Ready to add: ${subject} ${year} (${state}).\n\nStep 1/2: Upload the Question Paper PDF now (under 20 MB).`,
    });
    return;
  }

  if (text === "/cancel" && isAdmin(userId, env)) {
    await env.DB.prepare("DELETE FROM admin_uploads WHERE user_id = ?")
      .bind(userId)
      .run();
    await tg(env, "sendMessage", { chat_id: chatId, text: "Upload cancelled." });
    return;
  }

  if (text === "/drafts" && isAdmin(userId, env)) {
    const { results } = await env.DB.prepare(
      `SELECT p.id, p.subject, p.year, p.state, COUNT(q.id) AS q_count
       FROM papers p
       LEFT JOIN questions q ON q.paper_id = p.id
       WHERE p.status = 'draft'
       GROUP BY p.id
       ORDER BY p.id DESC`
    ).all();

    if (!results.length) {
      await tg(env, "sendMessage", { chat_id: chatId, text: "No draft papers." });
      return;
    }

    const lines = results.map(
      (r) => `#${r.id} — ${r.subject} ${r.year} ${r.state} (${r.q_count} Qs)`
    );
    const buttons = results.flatMap((r) => [
      [
        { text: `Preview #${r.id} Q1`, callback_data: `q:${r.id}:1` },
        { text: `Publish #${r.id}`, callback_data: `pub:${r.id}` },
        { text: `Delete #${r.id}`, callback_data: `del:${r.id}` },
      ],
    ]);

    await tg(env, "sendMessage", {
      chat_id: chatId,
      text: `Draft Papers:\n${lines.join("\n")}`,
      reply_markup: { inline_keyboard: buttons },
    });
    return;
  }

  if (text.startsWith("/publish ") && isAdmin(userId, env)) {
    const paperId = parseInt(text.split(/\s+/)[1], 10);
    await publishPaper(chatId, paperId, env);
    return;
  }

  if (text.startsWith("/delete ") && isAdmin(userId, env)) {
    const paperId = parseInt(text.split(/\s+/)[1], 10);
    await deletePaper(chatId, paperId, env);
    return;
  }

  // ----- ADMIN PDF UPLOAD FLOW -----
  if (msg.document && isAdmin(userId, env)) {
    const session = await env.DB.prepare(
      "SELECT * FROM admin_uploads WHERE user_id = ?"
    )
      .bind(userId)
      .first();

    if (!session) {
      await tg(env, "sendMessage", {
        chat_id: chatId,
        text: "Start with /add <Subject> <Year> <State> before uploading PDFs.",
      });
      return;
    }

    const fileName = (msg.document.file_name || "").toLowerCase();
    const fileSize = msg.document.file_size || 0;
    if (!fileName.endsWith(".pdf")) {
      await tg(env, "sendMessage", {
        chat_id: chatId,
        text: "Please upload a PDF file.",
      });
      return;
    }
    if (fileSize > 20 * 1024 * 1024) {
      await tg(env, "sendMessage", {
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

      await tg(env, "sendMessage", {
        chat_id: chatId,
        text: "Got the Question Paper PDF!\n\nStep 2/2: Now upload the Skema (Answer Key) PDF.",
      });
      return;
    }

    // Both PDFs received -> trigger GitHub Actions
    const skemaFileId = msg.document.file_id;
    await env.DB.prepare("DELETE FROM admin_uploads WHERE user_id = ?")
      .bind(userId)
      .run();

    const ok = await triggerGitHubWorkflow(env, {
      subject: session.subject,
      year: session.year,
      state: session.state,
      question_file_id: session.question_pdf_file_id,
      skema_file_id: skemaFileId,
      admin_chat_id: chatId,
    });

    if (ok) {
      await tg(env, "sendMessage", {
        chat_id: chatId,
        text: `Processing ${session.subject} ${session.year} (${session.state}) in GitHub Actions...\nI will message you here once all questions are cropped and saved as a draft.`,
      });
    } else {
      await tg(env, "sendMessage", {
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

async function handleCallback(cb, env) {
  const chatId = cb.message.chat.id;
  const msgId = cb.message.message_id;
  const userId = cb.from.id;
  const data = cb.data || "";

  await tg(env, "answerCallbackQuery", { callback_query_id: cb.id });

  if (data === "menu") {
    await sendSubjectMenu(chatId, msgId, env);
    return;
  }

  if (data.startsWith("sub:")) {
    const subject = data.slice(4);
    await sendYearMenu(chatId, msgId, subject, env);
    return;
  }

  if (data.startsWith("yr:")) {
    const [, subject, yearStr] = data.split(":");
    await sendStateMenu(chatId, msgId, subject, parseInt(yearStr, 10), env);
    return;
  }

  if (data.startsWith("paper:")) {
    const paperId = parseInt(data.slice(6), 10);
    await sendPaperIntro(chatId, msgId, paperId, env);
    return;
  }

  if (data.startsWith("q:")) {
    const [, paperIdStr, qNumStr] = data.split(":");
    await sendQuestion(chatId, parseInt(paperIdStr, 10), parseInt(qNumStr, 10), env);
    return;
  }

  if (data.startsWith("pub:") && isAdmin(userId, env)) {
    const paperId = parseInt(data.slice(4), 10);
    await publishPaper(chatId, paperId, env);
    return;
  }

  if (data.startsWith("del:") && isAdmin(userId, env)) {
    const paperId = parseInt(data.slice(4), 10);
    await deletePaper(chatId, paperId, env);
    return;
  }
}

// ---------- MENUS & QUIZ DELIVERY ----------

async function sendSubjectMenu(chatId, editMsgId, env) {
  const { results } = await env.DB.prepare(
    "SELECT DISTINCT subject FROM papers WHERE status = 'published' ORDER BY subject ASC"
  ).all();

  const text = results.length
    ? "Choose a Subject:"
    : "No published quizzes yet. Check back soon!";

  const buttons = chunkButtons(
    results.map((r) => ({ text: r.subject, callback_data: `sub:${r.subject}` })),
    2
  );

  const method = editMsgId ? "editMessageText" : "sendMessage";
  const payload = {
    chat_id: chatId,
    text,
    reply_markup: { inline_keyboard: buttons },
  };
  if (editMsgId) payload.message_id = editMsgId;
  await tg(env, method, payload);
}

async function sendYearMenu(chatId, editMsgId, subject, env) {
  const { results } = await env.DB.prepare(
    "SELECT DISTINCT year FROM papers WHERE status = 'published' AND subject = ? ORDER BY year DESC"
  )
    .bind(subject)
    .all();

  const buttons = chunkButtons(
    results.map((r) => ({
      text: String(r.year),
      callback_data: `yr:${subject}:${r.year}`,
    })),
    3
  );
  buttons.push([{ text: "Back to Subjects", callback_data: "menu" }]);

  await tg(env, "editMessageText", {
    chat_id: chatId,
    message_id: editMsgId,
    text: `${subject} — Choose Trial Year:`,
    reply_markup: { inline_keyboard: buttons },
  });
}

async function sendStateMenu(chatId, editMsgId, subject, year, env) {
  const { results } = await env.DB.prepare(
    "SELECT id, state FROM papers WHERE status = 'published' AND subject = ? AND year = ? ORDER BY state ASC"
  )
    .bind(subject, year)
    .all();

  const buttons = chunkButtons(
    results.map((r) => ({
      text: r.state,
      callback_data: `paper:${r.id}`,
    })),
    2
  );
  buttons.push([{ text: "Back to Years", callback_data: `sub:${subject}` }]);

  await tg(env, "editMessageText", {
    chat_id: chatId,
    message_id: editMsgId,
    text: `${subject} ${year} — Choose State:`,
    reply_markup: { inline_keyboard: buttons },
  });
}

async function sendPaperIntro(chatId, editMsgId, paperId, env) {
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
    await tg(env, "editMessageText", {
      chat_id: chatId,
      message_id: editMsgId,
      text: "This paper has no questions yet.",
      reply_markup: {
        inline_keyboard: [[{ text: "Back to Subjects", callback_data: "menu" }]],
      },
    });
    return;
  }

  const jumpRow = [];
  for (let start = 1; start <= paper.total; start += 10) {
    jumpRow.push({ text: `Q${start}`, callback_data: `q:${paper.id}:${start}` });
  }

  await tg(env, "editMessageText", {
    chat_id: chatId,
    message_id: editMsgId,
    text: `${paper.subject} • ${paper.year} • ${paper.state}\nTotal Questions: ${paper.total}\n\nTap Start to begin:`,
    reply_markup: {
      inline_keyboard: [
        [{ text: `Start Question ${paper.first_q}`, callback_data: `q:${paper.id}:${paper.first_q}` }],
        jumpRow,
        [{ text: "Back to States", callback_data: `yr:${paper.subject}:${paper.year}` }],
      ],
    },
  });
}

async function sendQuestion(chatId, paperId, qNum, env) {
  const q = await env.DB.prepare(
    "SELECT q_num, file_id, correct_option, explanation FROM questions WHERE paper_id = ? AND q_num = ?"
  )
    .bind(paperId, qNum)
    .first();

  if (!q) {
    await tg(env, "sendMessage", {
      chat_id: chatId,
      text: "End of paper! Great job.",
      reply_markup: {
        inline_keyboard: [[{ text: "Choose Another Paper", callback_data: "menu" }]],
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

  // 1. Send cropped question image
  await tg(env, "sendPhoto", {
    chat_id: chatId,
    photo: q.file_id,
    caption: String(q.q_num),
  });

  // 2. Send native Telegram Anonymous Quiz poll with navigation buttons
  const navRow = [];
  if (prevRow?.prev_q) {
    navRow.push({ text: `Prev (Q${prevRow.prev_q})`, callback_data: `q:${paperId}:${prevRow.prev_q}` });
  }
  if (nextRow?.next_q) {
    navRow.push({ text: `Next (Q${nextRow.next_q})`, callback_data: `q:${paperId}:${nextRow.next_q}` });
  } else {
    navRow.push({ text: "Finish", callback_data: "menu" });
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
        [{ text: "All Subjects", callback_data: "menu" }],
      ],
    },
  };

  if (q.explanation) {
    pollPayload.explanation = q.explanation.slice(0, 200);
  }

  await tg(env, "sendPoll", pollPayload);
}

// ---------- ADMIN HELPERS ----------

async function publishPaper(chatId, paperId, env) {
  await env.DB.prepare("UPDATE papers SET status = 'published' WHERE id = ?")
    .bind(paperId)
    .run();
  await tg(env, "sendMessage", {
    chat_id: chatId,
    text: `Paper #${paperId} is now PUBLISHED and available to everyone!`,
  });
}

async function deletePaper(chatId, paperId, env) {
  await env.DB.prepare("DELETE FROM questions WHERE paper_id = ?")
    .bind(paperId)
    .run();
  await env.DB.prepare("DELETE FROM papers WHERE id = ?")
    .bind(paperId)
    .run();
  await tg(env, "sendMessage", {
    chat_id: chatId,
    text: `Paper #${paperId} deleted.`,
  });
}
