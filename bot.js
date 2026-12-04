#!/usr/bin/env node
/**
 * Bot Creator Alight Motion 1 Tahun - Bot Telegram claim Alight Motion Pro 1 tahun (Node.js)
 * Alur Creator:
 *   1. User kirim email
 *   2. Bot kirim magic link via API  POST /api/send-link
 *   3. User cek email, salin magic link, lalu tempel ke bot
 *   4. Bot verifikasi via API       POST /api/verify-link
 *   5. Pro 1 Tahun aktif
 *
 * API: https://am-api-service.vercel.app/docs
 * Butuh di .env:
 *   BOT_TOKEN  - dari @BotFather
 *   AM_API_KEY - am_live_... klaim gratis di web API di atas
 *   OWNER_USERNAME - untuk button Owner (default: mello088)
 *   NOTIF_CHANNEL_ID - channel tujuan notif akun berhasil dibuat (opsional)
 */

require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');

const BOT_TOKEN = (process.env.BOT_TOKEN || '').trim();
const AM_API_KEY = (process.env.AM_API_KEY || '').trim();
const API_BASE = (process.env.AM_API_BASE || 'https://am-api-service.vercel.app').replace(/\/+$/, '');
const OWNER_USERNAME = (process.env.OWNER_USERNAME || 'mello088').trim().replace(/^@/, '');
const NOTIF_CHANNEL_ID = (process.env.NOTIF_CHANNEL_ID || '').trim();

if (!BOT_TOKEN) {
  console.error('BOT_TOKEN belum diisi di .env - ambil dari @BotFather');
  process.exit(1);
}
if (!AM_API_KEY) {
  console.error('AM_API_KEY belum diisi di .env - klaim gratis di https://am-api-service.vercel.app/docs');
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);

// State per user: Map<userId, { step: 'ask_email'|'ask_magic_link', email?: string }>
const sessions = new Map();

// ---------- Statistik: total user ----------
// Setiap user yang pernah berinteraksi dicatat satu kali berdasarkan ID Telegram.
// Data disimpan di data/users.json agar total user tidak hilang saat bot dimulai ulang.
const fs = require('fs');
const path = require('path');
const USERS_FILE = path.join(__dirname, 'data', 'users.json');
const users = new Set();
try {
  const saved = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
  if (Array.isArray(saved)) saved.forEach((id) => users.add(id));
} catch { /* file belum ada, mulai dari kosong */ }

function saveUsers() {
  try {
    fs.mkdirSync(path.dirname(USERS_FILE), { recursive: true });
    fs.writeFileSync(USERS_FILE, JSON.stringify([...users]));
  } catch (err) {
    console.error('Gagal menyimpan data user:', err.message);
  }
}

function registerUser(ctx) {
  if (ctx.from && !users.has(ctx.from.id)) {
    users.add(ctx.from.id);
    saveUsers();
  }
}

bot.use((ctx, next) => { registerUser(ctx); return next(); });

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

// Untuk pesan berformat HTML: teks dari luar (email, balasan API) wajib diamankan dulu.
function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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
    '<blockquote><b>Claim berhasil</b></blockquote>',
    '',
    `Email: <code>${escapeHtml(email)}</code>`,
    'Status: <b>Premium aktif</b>',
    'Durasi: <b>1 tahun (365 hari)</b>',
  ];
  if (status && String(status).toLowerCase() !== 'premium_active') lines.push(`Detail status: <code>${escapeHtml(status)}</code>`);
  if (expires) lines.push(`Berlaku sampai: <code>${escapeHtml(expires)}</code>`);
  if (uid) lines.push(`UID: <code>${escapeHtml(uid)}</code>`);
  if (token) lines.push(`Token: <code>${escapeHtml(String(token).slice(0, 40))}...</code>`);
  lines.push('', 'Sekarang masuk di aplikasi Alight Motion memakai email di atas.', 'Kalau status Pro belum muncul, tutup lalu buka lagi aplikasinya.');
  if (!status && !expires && !uid) {
    lines.push('', 'Detail dari API:', '<pre>' + escapeHtml(JSON.stringify(data, null, 2).slice(0, 1200)) + '</pre>');
  }
  return lines.join('\n');
}

// ---------- Notif channel: akun berhasil dibuat ----------
// Setiap claim yang berhasil juga dilaporkan ke channel Telegram agar owner
// bisa memantau akun yang sudah dibuat. Channel diatur lewat NOTIF_CHANNEL_ID
// di .env, isinya ID channel (contoh: -1001234567890) atau username channel
// (contoh: @namachannel). Bot harus menjadi admin di channel tersebut.
// Apabila NOTIF_CHANNEL_ID kosong, notif tidak dikirim.

// Sensor email untuk notif channel: hanya 2 huruf pertama yang ditampilkan,
// sisanya diganti bintang. Contoh: namakamu@gmail.com menjadi na***@gmail.com
function maskEmail(email) {
  const at = email.indexOf('@');
  if (at <= 0) return email;
  const local = email.slice(0, at);
  const domain = email.slice(at);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***${domain}`;
}

function formatNotif(ctx, data, email) {
  const waktu = new Date().toLocaleString('id-ID', {
    timeZone: 'Asia/Makassar',
    day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
  const oleh = ctx.from.username
    ? `@${ctx.from.username} (${ctx.from.id})`
    : `${ctx.from.first_name || 'User'} (${ctx.from.id})`;
  const lines = [
    '<blockquote><b>Akun berhasil dibuat</b></blockquote>',
    '',
    `Email: <code>${escapeHtml(maskEmail(email))}</code>`,
    'Paket: Alight Motion Pro',
    'Status: <b>Premium aktif</b>',
    'Durasi: <b>1 tahun (365 hari)</b>',
    `Dibuat oleh: ${escapeHtml(oleh)}`,
    `Waktu: ${escapeHtml(waktu)} WITA`,
  ];
  return lines.join('\n');
}

async function sendSuccessNotif(ctx, data, email) {
  if (!NOTIF_CHANNEL_ID) return;
  try {
    await bot.telegram.sendMessage(NOTIF_CHANNEL_ID, formatNotif(ctx, data, email), { parse_mode: 'HTML' });
  } catch (err) {
    console.error('Gagal mengirim notif ke channel:', err.message);
  }
}

// ---------- Keyboards ----------

function ownerButton() {
  return Markup.button.url('Owner', `https://t.me/${OWNER_USERNAME}`);
}

function mainMenu() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('Create', 'claim')],
    [ownerButton(), Markup.button.callback('Panduan', 'help')],
  ]);
}

function cancelMenu() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('Batalkan', 'cancel')],
  ]);
}

function backMenu() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('Back', 'back')],
  ]);
}

// ---------- Texts ----------

// Teks awal memakai format HTML agar tag blockquote tampil sebagai label berwarna
// di Telegram, bukan sebagai teks biasa. Pemanggilnya wajib memakai parse_mode HTML.
function startText() {
  return [
    '<blockquote><b>Bot Creator Alight Motion 1 Tahun</b></blockquote>',
    '',
    'Information',
    `Total user: ${users.size}`,
    `Developer: @${OWNER_USERNAME}`,
    '',
    'Pilih menu di bawah:',
  ].join('\n');
}

// Semua judul pesan memakai tag blockquote HTML agar tampil sebagai label berwarna.
// Pemanggil teks-teks ini wajib memakai parse_mode HTML.
const HELP_TEXT = [
  '<blockquote><b>Panduan</b></blockquote>',
  '',
  '<b>Create</b> - Tekan tombol Create di menu /start untuk mulai claim (kirim email, lalu tempel magic link)',
  '<b>/owner</b> - Hubungi owner bot',
  '<b>Back</b> - Tekan tombol Back di bawah untuk kembali ke menu awal',
  '',
  '<blockquote><b>Magic link ada di mana?</b></blockquote>',
  'Cek inbox atau folder spam email kamu, dari <b>Alight Creative</b>.',
  'Jangan klik link tersebut dulu. Salin linknya (tekan lama, lalu pilih salin URL), kemudian tempel ke bot.',
  'Biasanya link mengandung <code>oobCode=...</code>',
  '',
  '<b>Link kedaluwarsa?</b> Ulangi dari /start, lalu tekan tombol Create lagi memakai email yang sama.',
].join('\n');

const ASK_EMAIL_TEXT = '<blockquote><b>Kirim email kamu</b></blockquote>\n\nContoh: <code>namakamu@gmail.com</code>\n\nMagic link akan dikirim ke email ini, jadi pastikan aktif dan bisa dibuka.';

// ---------- Handlers ----------

bot.start((ctx) => ctx.reply(startText(), { parse_mode: 'HTML', ...mainMenu() }));
bot.help((ctx) => ctx.reply(HELP_TEXT, { parse_mode: 'HTML', ...backMenu() }));

bot.command('owner', (ctx) =>
  ctx.reply(`Owner: @${OWNER_USERNAME}`, Markup.inlineKeyboard([[ownerButton()]]))
);

// Semua tombol mengubah pesan yang sama di tempat, tidak membuat pesan baru di bawahnya.
async function editInPlace(ctx, text, extra) {
  try {
    await ctx.editMessageText(text, extra);
  } catch (err) {
    const desc = (err && err.response && err.response.description) || '';
    if (!desc.includes('message is not modified')) {
      await ctx.reply(text, extra).catch(() => {});
    }
  }
}

bot.action('claim', async (ctx) => {
  await ctx.answerCbQuery();
  sessions.set(ctx.from.id, { step: 'ask_email' });
  return editInPlace(ctx, ASK_EMAIL_TEXT, { parse_mode: 'HTML', ...cancelMenu() });
});

bot.action('help', async (ctx) => {
  await ctx.answerCbQuery();
  return editInPlace(ctx, HELP_TEXT, { parse_mode: 'HTML', ...backMenu() });
});

bot.action('back', async (ctx) => {
  await ctx.answerCbQuery();
  return editInPlace(ctx, startText(), { parse_mode: 'HTML', ...mainMenu() });
});

bot.action('cancel', async (ctx) => {
  const hadSession = sessions.delete(ctx.from.id);
  await ctx.answerCbQuery(hadSession ? 'Proses dibatalkan' : 'Tidak ada proses yang sedang berjalan');
  return editInPlace(ctx, startText(), { parse_mode: 'HTML', ...mainMenu() });
});

// Flow utama: semua teks non-command masuk sini
// ---------- Animasi proses ----------
// Pesan proses diedit bergantian setiap 800 ms sehingga tampak seperti animasi
// selama bot menunggu jawaban dari API. Animasi berhenti begitu proses selesai,
// lalu pesan yang sama diubah menjadi hasil akhir.

function animationFrames(label) {
  const frames = [];
  for (let filled = 0; filled <= 10; filled += 1) {
    const bar = '#'.repeat(filled) + '-'.repeat(10 - filled);
    frames.push(`${label}\n[${bar}] ${filled * 10}%\nSedang diproses, mohon tunggu...`);
  }
  return frames;
}

function animateMessage(ctx, messageId, frames) {
  let i = 0;
  const timer = setInterval(() => {
    i += 1;
    ctx.telegram.editMessageText(ctx.chat.id, messageId, undefined, frames[i % frames.length]).catch(() => {});
  }, 800);
  return () => clearInterval(timer);
}

bot.on('text', async (ctx) => {
  const session = sessions.get(ctx.from.id);
  const text = ctx.message.text.trim();

  if (!session) {
    return ctx.reply('Ketik /start untuk mulai, lalu tekan tombol Create.');
  }

  // Step 1: terima email -> kirim magic link
  if (session.step === 'ask_email') {
    const email = text.toLowerCase();
    if (!EMAIL_RE.test(email)) {
      return ctx.reply('Email tidak valid. Coba lagi ya.\nContoh: `namakamu@gmail.com`', { parse_mode: 'Markdown', ...cancelMenu() });
    }

    const frames = animationFrames(`Mengirim magic link ke ${email}`);
    const msg = await ctx.reply(frames[0]);
    const stopAnimation = animateMessage(ctx, msg.message_id, frames);
    const { ok, data, status } = await apiPost('/api/send-link', { email });
    stopAnimation();

    if (!ok) {
      sessions.delete(ctx.from.id);
      return ctx.telegram.editMessageText(ctx.chat.id, msg.message_id, undefined,
        `<blockquote><b>Gagal kirim magic link</b></blockquote>\nKode: HTTP ${status}\n\n${escapeHtml(apiErrorMsg(data))}\n\nCek lagi emailnya, atau ulangi dari /start\nKalau error-nya soal API Key, owner bot harus klaim key dulu di am-api-service.vercel.app/docs`,
        { parse_mode: 'HTML' }).catch(() => ctx.reply('Gagal kirim magic link. Ulangi dari /start, lalu tekan tombol Create lagi'));
    }

    sessions.set(ctx.from.id, { step: 'ask_magic_link', email });
    return ctx.telegram.editMessageText(ctx.chat.id, msg.message_id, undefined,
      `<blockquote><b>Magic link terkirim</b></blockquote>\n\nCek inbox (dan folder spam) di <code>${escapeHtml(email)}</code>\nDari: Alight Creative\n\n<b>Salin link di email itu, lalu tempel ke sini.</b>\nTekan lama link tersebut, pilih salin URL, lalu tempel di chat ini.\n\nTekan tombol Batalkan di bawah apabila ingin membatalkan.`,
      { parse_mode: 'HTML', ...cancelMenu() });
  }

  // Step 2: terima magic link -> verify
  if (session.step === 'ask_magic_link') {
    const email = session.email;
    if (!email) {
      sessions.delete(ctx.from.id);
      return ctx.reply('Sesi habis. Ketik /start, lalu tekan tombol Create lagi');
    }

    const match = text.match(/https?:\/\/\S+/);
    const magicLink = match ? match[0] : text;

    if (!magicLink.includes('oobCode') && !/alight|firebase/i.test(magicLink)) {
      return ctx.reply('Itu sepertinya bukan magic link Alight Motion.\nMagic link yang benar biasanya panjang dan ada `oobCode=...` di dalamnya.\n\nSalin ulang link dari email, lalu tempel lagi ke sini:', { ...cancelMenu() });
    }

    const frames = animationFrames('Membuat akun dan mengaktifkan Pro 1 tahun');
    const msg = await ctx.reply(frames[0]);
    const stopAnimation = animateMessage(ctx, msg.message_id, frames);
    const { ok, data, status } = await apiPost('/api/verify-link', { email, magicLink }, 45000);
    stopAnimation();

    if (!ok) {
      return ctx.telegram.editMessageText(ctx.chat.id, msg.message_id, undefined,
        `<blockquote><b>Verifikasi gagal</b></blockquote>\nKode: HTTP ${status}\n\n${escapeHtml(apiErrorMsg(data))}\n\nPenyebab umum:\n- Link sudah dipakai atau kedaluwarsa, ulangi dari /start\n- Email tidak sama dengan yang menerima link\n- Link terpotong saat disalin, salin URL secara lengkap`,
        { parse_mode: 'HTML' }).catch(() => {});
    }

    sessions.delete(ctx.from.id);
    await sendSuccessNotif(ctx, data, email);
    return ctx.telegram.editMessageText(ctx.chat.id, msg.message_id, undefined,
      formatResult(data, email), { parse_mode: 'HTML' }).catch(() => ctx.reply(formatResult(data, email), { parse_mode: 'HTML' }));
  }
});

bot.catch((err, ctx) => {
  console.error(`Error untuk ${ctx.updateType}:`, err);
});

// Menu perintah di kiri bawah (tombol biru bertuliskan Menu di Telegram)
// Tombol ini hanya muncul setelah daftar perintah ini didaftarkan ke Telegram.
bot.telegram.setMyCommands([
  { command: 'start', description: 'Mulai bot dan tampilkan menu utama' },
]).catch((err) => console.error('Gagal mendaftarkan menu perintah:', err));

bot.launch();
console.log('Bot claim Alight Motion (Node.js) berjalan.');

// Graceful stop
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
