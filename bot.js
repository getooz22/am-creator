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
 */

require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');

const BOT_TOKEN = (process.env.BOT_TOKEN || '').trim();
const AM_API_KEY = (process.env.AM_API_KEY || '').trim();
const API_BASE = (process.env.AM_API_BASE || 'https://am-api-service.vercel.app').replace(/\/+$/, '');
const OWNER_USERNAME = (process.env.OWNER_USERNAME || 'mello088').trim().replace(/^@/, '');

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

// Banner tampilan awal disimpan sebagai file banner.png di folder yang sama
// dengan bot.js. Banner dipasang oleh owner melalui perintah /setbanner.
// Apabila file tersebut ada, /start mengirim foto banner dengan teks awal sebagai caption.
const BANNER_FILE = path.join(__dirname, 'banner.png');

bot.start(async (ctx) => {
  if (fs.existsSync(BANNER_FILE)) {
    try {
      return await ctx.replyWithPhoto(
        { source: fs.createReadStream(BANNER_FILE) },
        { caption: startText(), parse_mode: 'HTML', ...mainMenu() }
      );
    } catch { /* apabila gagal, kirim teks awal saja di bawah */ }
  }
  return ctx.reply(startText(), { parse_mode: 'HTML', ...mainMenu() });
});
bot.help((ctx) => ctx.reply(HELP_TEXT, { parse_mode: 'HTML', ...backMenu() }));

// ---------- Banner oleh owner ----------

// Owner dikenali dari username Telegram yang sama dengan OWNER_USERNAME di .env.
function isOwner(ctx) {
  return Boolean(ctx.from && ctx.from.username &&
    ctx.from.username.toLowerCase() === String(OWNER_USERNAME).toLowerCase());
}

// Unduh foto dari Telegram lalu simpan sebagai banner.png.
async function saveBanner(ctx, photoSizes) {
  const largest = photoSizes[photoSizes.length - 1];
  const link = await ctx.telegram.getFileLink(largest.file_id);
  const res = await fetch(link.href);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(BANNER_FILE, buffer);
}

// /setbanner: owner mengirim perintah ini, lalu mengirim foto bannernya.
// Foto juga bisa langsung dikirim dengan caption /setbanner, atau perintah ini
// dikirim sebagai balasan (reply) pada sebuah foto.
bot.command('setbanner', async (ctx) => {
  if (!isOwner(ctx)) return ctx.reply('Perintah ini khusus owner bot.');
  const replied = ctx.message.reply_to_message;
  if (replied && replied.photo) {
    try {
      await saveBanner(ctx, replied.photo);
      return ctx.reply('Banner berhasil dipasang. Tekan /start untuk melihat hasilnya.');
    } catch {
      return ctx.reply('Banner gagal dipasang. Coba kirim lagi fotonya.');
    }
  }
  sessions.set(ctx.from.id, { step: 'await_banner' });
  return ctx.reply('Kirim foto yang mau dijadikan banner tampilan awal.');
});

// Foto yang masuk: diproses apabila caption-nya /setbanner atau owner sedang
// berada di langkah mengirim banner setelah /setbanner.
bot.on('photo', async (ctx) => {
  const session = sessions.get(ctx.from.id);
  const caption = (ctx.message.caption || '').trim().toLowerCase();
  const wantsBanner = caption.startsWith('/setbanner') || (session && session.step === 'await_banner');
  if (!wantsBanner) return;
  if (!isOwner(ctx)) return ctx.reply('Perintah ini khusus owner bot.');
  sessions.delete(ctx.from.id);
  try {
    await saveBanner(ctx, ctx.message.photo);
    return ctx.reply('Banner berhasil dipasang. Tekan /start untuk melihat hasilnya.');
  } catch {
    return ctx.reply('Banner gagal dipasang. Coba kirim lagi fotonya.');
  }
});

bot.command('owner', (ctx) =>
  ctx.reply(`Owner: @${OWNER_USERNAME}`, Markup.inlineKeyboard([[ownerButton()]]))
);

// Semua tombol mengubah pesan yang sama di tempat, tidak membuat pesan baru di bawahnya.
async function editInPlace(ctx, text, extra) {
  try {
    // Pesan awal berupa foto banner: teksnya berada di caption, jadi caption yang diubah.
    const msg = ctx.callbackQuery && ctx.callbackQuery.message;
    if (msg && msg.photo) await ctx.editMessageCaption(text, extra);
    else await ctx.editMessageText(text, extra);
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

    const msg = await ctx.reply(`Mengirim magic link ke \`${email}\`...`, { parse_mode: 'Markdown' });
    const { ok, data, status } = await apiPost('/api/send-link', { email });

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

    const msg = await ctx.reply('Memverifikasi magic link dan mengaktifkan Pro 1 tahun...');
    const { ok, data, status } = await apiPost('/api/verify-link', { email, magicLink }, 45000);

    if (!ok) {
      return ctx.telegram.editMessageText(ctx.chat.id, msg.message_id, undefined,
        `<blockquote><b>Verifikasi gagal</b></blockquote>\nKode: HTTP ${status}\n\n${escapeHtml(apiErrorMsg(data))}\n\nPenyebab umum:\n- Link sudah dipakai atau kedaluwarsa, ulangi dari /start\n- Email tidak sama dengan yang menerima link\n- Link terpotong saat disalin, salin URL secara lengkap`,
        { parse_mode: 'HTML' }).catch(() => {});
    }

    sessions.delete(ctx.from.id);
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
  { command: 'setbanner', description: 'Pasang banner tampilan awal (khusus owner)' },
]).catch((err) => console.error('Gagal mendaftarkan menu perintah:', err));

bot.launch();
console.log('Bot claim Alight Motion (Node.js) berjalan.');

// Graceful stop
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
