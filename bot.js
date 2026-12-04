#!/usr/bin/env node
/**
 * Bot Telegram - Claim Alight Motion Pro 1 Tahun (Node.js)
 * Alur Creator:
 *   1. User kirim email
 *   2. Bot kirim magic link via API  POST /api/send-link
 *   3. User cek email, copy magic link, paste ke bot
 *   4. Bot verifikasi via API       POST /api/verify-link
 *   5. Pro 1 Tahun aktif
 *
 * API: https://am-api-service.vercel.app/docs
 * Butuh di .env:
 *   BOT_TOKEN  - dari @BotFather
 *   AM_API_KEY - am_live_... klaim gratis di web API di atas
 *   OWNER_USERNAME / OWNER_ID - untuk button Owner
 */

require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');

const BOT_TOKEN = (process.env.BOT_TOKEN || '').trim();
const AM_API_KEY = (process.env.AM_API_KEY || '').trim();
const API_BASE = (process.env.AM_API_BASE || 'https://am-api-service.vercel.app').replace(/\/+$/, '');
const OWNER_USERNAME = (process.env.OWNER_USERNAME || 'mello088').trim().replace(/^@/, '');
const OWNER_ID = (process.env.OWNER_ID || '').trim();
const OWNER_NAME = (process.env.OWNER_NAME || 'Owner').trim() || 'Owner';

if (!BOT_TOKEN) {
  console.error('❌ BOT_TOKEN belum diisi di .env - ambil dari @BotFather');
  process.exit(1);
}
if (!AM_API_KEY) {
  console.error('❌ AM_API_KEY belum diisi di .env - klaim gratis di https://am-api-service.vercel.app/docs');
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);

// State per user: Map<userId, { step: 'ask_email'|'ask_magic_link', email?: string }>
const sessions = new Map();

const EMAIL_RE = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;

// ---------- API Client (native fetch, Node 18+) ----------

async function apiPost(path, payload, timeoutMs = 30000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': AM_API_KEY },
      body: JSON.stringify(payload || {}),
      signal: ctrl.signal,
    });
    let data;
    try { data = await r.json(); } catch { data = { raw: await r.text().catch(() => '') }; }
    let ok = r.ok && data.success !== false;
    if (r.ok && !('success' in data)) ok = true;
    return { ok, data, status: r.status };
  } catch (e) {
    return { ok: false, data: { error: `Gagal konek ke API: ${e.message}` }, status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

function apiErrorMsg(data) {
  return data.error || data.message || data.msg || JSON.stringify(data, null, 2).slice(0, 800);
}

function formatResult(data, email) {
  const flat = {};
  (function walk(obj, prefix = '') {
    if (obj && typeof obj === 'object') {
      if (Array.isArray(obj)) obj.forEach((v, i) => walk(v, `${prefix}${i}.`));
      else Object.entries(obj).forEach(([k, v]) => {
        if (v && typeof v === 'object') walk(v, `${prefix}${k}.`);
        else flat[(prefix + k).toLowerCase()] = v;
      });
    }
  })(data);

  const pick = (...keys) => {
    for (const k of Object.keys(flat)) {
      for (const want of keys) if (k.includes(want)) return flat[k];
    }
    return null;
  };

  const status = pick('status', 'premium', 'plan', 'subscription');
  const expires = pick('expire', 'expiry', 'validuntil', 'valid_until', 'enddate');
  const token = pick('idtoken', 'id_token', 'accesstoken', 'refresh');
  const uid = pick('uid', 'localid', 'userid');

  const lines = [
    '✅ *CLAIM BERHASIL!*',
    '',
    `📧 Email: \`${email}\``,
    '👑 Status: *PREMIUM\\_ACTIVE*',
    '⏳ Durasi: *1 Tahun (365 hari)*',
  ];
  if (status && String(status).toLowerCase() !== 'premium_active') lines.push(`📌 Detail Status: \`${status}\``);
  if (expires) lines.push(`📅 Expires: \`${expires}\``);
  if (uid) lines.push(`🆔 UID: \`${uid}\``);
  if (token) lines.push(`🔑 Token: \`${String(token).slice(0, 40)}...\``);
  lines.push('', 'Sekarang login di aplikasi Alight Motion pakai email di atas.', 'Kalau belum muncul Pro, tutup & buka lagi aplikasinya.');
  if (!status && !expires && !uid) {
    lines.push('', 'Detail dari API:', '```json\n' + JSON.stringify(data, null, 2).slice(0, 1200) + '\n```');
  }
  return lines.join('\n');
}

// ---------- Keyboards ----------

function ownerButton() {
  if (OWNER_USERNAME) return Markup.button.url('👑 Owner', `https://t.me/${OWNER_USERNAME}`);
  if (OWNER_ID) return Markup.button.url('👑 Owner', `tg://user?id=${OWNER_ID}`);
  return Markup.button.callback('👑 Owner', 'owner');
}

function mainMenu() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('🚀 Claim Pro 1 Tahun', 'claim')],
    [ownerButton(), Markup.button.callback('❓ Bantuan', 'help')],
  ]);
}

// ---------- Texts ----------

const START_TEXT = [
  '👋 *Bot Claim Alight Motion Pro 1 Tahun*',
  '',
  'Alurnya gampang:',
  '1️⃣ Kirim email kamu',
  '2️⃣ Magic link dikirim ke email itu',
  '3️⃣ Buka email, copy magic link-nya, paste ke bot',
  '4️⃣ Pro 1 tahun langsung aktif ✅',
  '',
  'Pilih menu di bawah:',
].join('\n');

const HELP_TEXT = [
  '❓ *Bantuan*',
  '',
  '*/claim* - Mulai claim (kirim email → paste magic link)',
  '*/owner* - Hubungi owner bot',
  '*/cancel* - Batalkan proses yang lagi jalan',
  '',
  '*Magic link di mana?*',
  'Cek Inbox / Spam email kamu, dari *Alight Creative*.',
  'Klik link-nya? *Jangan dulu* - copy link-nya (tekan lama → Salin URL) lalu paste ke bot.',
  'Biasanya link mengandung `oobCode=...`',
  '',
  '*Link expired?* Ulangi /claim pakai email yang sama.',
].join('\n');

const ASK_EMAIL_TEXT = '📧 *Kirim email kamu*\n\nContoh: `namakamu@gmail.com`\n\nMagic link akan dikirim ke email ini, jadi pastikan aktif & bisa dibuka.';

// ---------- Handlers ----------

bot.start((ctx) => ctx.reply(START_TEXT, { parse_mode: 'Markdown', ...mainMenu() }));
bot.help((ctx) => ctx.reply(HELP_TEXT, { parse_mode: 'Markdown' }));

bot.command('owner', (ctx) => {
  if (OWNER_USERNAME) {
    return ctx.reply(`👑 Owner: @${OWNER_USERNAME}`, Markup.inlineKeyboard([[ownerButton()]]));
  }
  return ctx.reply(
    `👑 *${OWNER_NAME}*\n\nOwner belum mengatur username Telegram di bot ini.\nIsi \`OWNER_USERNAME=username_kamu\` (tanpa @) di file \`.env\`, lalu restart bot.`,
    { parse_mode: 'Markdown' }
  );
});

async function claimStart(ctx) {
  sessions.set(ctx.from.id, { step: 'ask_email' });
  return ctx.reply(ASK_EMAIL_TEXT, { parse_mode: 'Markdown' });
}

bot.command('claim', claimStart);
bot.action('claim', async (ctx) => { await ctx.answerCbQuery(); return claimStart(ctx); });

bot.action('help', async (ctx) => {
  await ctx.answerCbQuery();
  return ctx.reply(HELP_TEXT, { parse_mode: 'Markdown' });
});

bot.action('owner', async (ctx) => {
  await ctx.answerCbQuery();
  return ctx.reply(
    `👑 *${OWNER_NAME}*\n\nOwner belum mengatur username Telegram di bot ini.\nIsi \`OWNER_USERNAME=username_kamu\` (tanpa @) di file \`.env\`, lalu restart bot.`,
    { parse_mode: 'Markdown' }
  );
});

bot.command('cancel', (ctx) => {
  sessions.delete(ctx.from.id);
  return ctx.reply('❌ Proses dibatalkan. Ketik /start untuk mulai lagi.');
});

// Flow utama: semua teks non-command masuk sini
bot.on('text', async (ctx) => {
  const session = sessions.get(ctx.from.id);
  const text = ctx.message.text.trim();

  if (!session) {
    return ctx.reply('Ketik /start untuk mulai, lalu tap 🚀 Claim Pro 1 Tahun.');
  }

  // Step 1: terima email -> kirim magic link
  if (session.step === 'ask_email') {
    const email = text.toLowerCase();
    if (!EMAIL_RE.test(email)) {
      return ctx.reply('❌ Email tidak valid. Coba lagi ya.\nContoh: `namakamu@gmail.com`', { parse_mode: 'Markdown' });
    }

    const msg = await ctx.reply(`⏳ Mengirim magic link ke \`${email}\`...`, { parse_mode: 'Markdown' });
    const { ok, data, status } = await apiPost('/api/send-link', { email });

    if (!ok) {
      sessions.delete(ctx.from.id);
      return ctx.telegram.editMessageText(ctx.chat.id, msg.message_id, undefined,
        `❌ *Gagal kirim magic link* (HTTP ${status})\n\n${apiErrorMsg(data)}\n\nCek lagi emailnya, atau ulangi dengan /claim\nKalau error-nya soal API Key, owner bot harus klaim key dulu di am-api-service.vercel.app/docs`,
        { parse_mode: 'Markdown' }).catch(() => ctx.reply('❌ Gagal kirim magic link. Ulangi dengan /claim'));
    }

    sessions.set(ctx.from.id, { step: 'ask_magic_link', email });
    return ctx.telegram.editMessageText(ctx.chat.id, msg.message_id, undefined,
      `✅ *Magic link terkirim!*\n\n📬 Cek Inbox (dan Spam) di \`${email}\`\nDari: Alight Creative\n\n👉 *Copy link di email itu, lalu paste ke sini.*\nTekan lama link-nya → Salin URL → paste di chat ini.\n\nKetik /cancel kalau mau batal.`,
      { parse_mode: 'Markdown' });
  }

  // Step 2: terima magic link -> verify
  if (session.step === 'ask_magic_link') {
    const email = session.email;
    if (!email) {
      sessions.delete(ctx.from.id);
      return ctx.reply('Sesi habis. Mulai lagi dengan /claim');
    }

    const match = text.match(/https?:\/\/\S+/);
    const magicLink = match ? match[0] : text;

    if (!magicLink.includes('oobCode') && !/alight|firebase/i.test(magicLink)) {
      return ctx.reply('⚠️ Itu kayaknya bukan magic link Alight Motion.\nMagic link yang benar biasanya panjang & ada `oobCode=...` di dalamnya.\n\nCopy ulang link dari email, lalu paste lagi ke sini:');
    }

    const msg = await ctx.reply('⏳ Memverifikasi magic link & mengaktifkan Pro 1 tahun...');
    const { ok, data, status } = await apiPost('/api/verify-link', { email, magicLink }, 45000);

    if (!ok) {
      return ctx.telegram.editMessageText(ctx.chat.id, msg.message_id, undefined,
        `❌ *Verifikasi gagal* (HTTP ${status})\n\n${apiErrorMsg(data)}\n\nPenyebab umum:\n• Link sudah dipakai / expired → ulangi /claim\n• Email tidak sama dengan yang menerima link\n• Link terpotong saat copy → copy full URL`,
        { parse_mode: 'Markdown' }).catch(() => {});
    }

    sessions.delete(ctx.from.id);
    return ctx.telegram.editMessageText(ctx.chat.id, msg.message_id, undefined,
      formatResult(data, email), { parse_mode: 'Markdown' }).catch(() => ctx.reply(formatResult(data, email)));
  }
});

bot.catch((err, ctx) => {
  console.error(`Error untuk ${ctx.updateType}:`, err);
});

bot.launch();
console.log('🤖 Bot Alight Motion Claim (Node.js) berjalan...');

// Graceful stop
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
