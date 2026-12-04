#!/usr/bin/env python3
"""
Bot Telegram - Claim Alight Motion Pro 1 Tahun
Alur Creator:
  1. User kirim email
  2. Bot kirim magic link via API  POST /api/send-link
  3. User cek email, copy magic link, paste ke bot
  4. Bot verifikasi via API       POST /api/verify-link
  5. Pro 1 Tahun aktif

API: https://am-api-service.vercel.app/docs
Butuh:
  BOT_TOKEN  - dari @BotFather
  AM_API_KEY - am_live_... klaim gratis di https://am-api-service.vercel.app/docs
               (wajib follow Saluran WhatsApp dulu di web itu)
"""

import os
import re
import json
import logging
from dotenv import load_dotenv

import httpx
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup
from telegram.ext import (
    Application, CommandHandler, MessageHandler, CallbackQueryHandler,
    ConversationHandler, ContextTypes, filters,
)

load_dotenv()

BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
AM_API_KEY = os.getenv("AM_API_KEY", "").strip()
API_BASE = os.getenv("AM_API_BASE", "https://am-api-service.vercel.app").rstrip("/")
# Owner - isi salah satu di .env
OWNER_USERNAME = os.getenv("OWNER_USERNAME", "").strip().lstrip("@")  # contoh: cjnn (tanpa @)
OWNER_ID = os.getenv("OWNER_ID", "").strip()  # alternatif kalau tidak punya username, contoh: 123456789
OWNER_NAME = os.getenv("OWNER_NAME", "Owner").strip() or "Owner"

logging.basicConfig(
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    level=logging.INFO,
)
logger = logging.getLogger(__name__)

# States
ASK_EMAIL, ASK_MAGIC_LINK = range(2)

EMAIL_RE = re.compile(r"^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$")

# ---------- API Client ----------

def api_headers():
    return {
        "Content-Type": "application/json",
        "x-api-key": AM_API_KEY,
    }

async def api_post(path: str, payload: dict | None = None, timeout: int = 30):
    """Return (ok: bool, data: dict, status_code: int)"""
    url = f"{API_BASE}{path}"
    async with httpx.AsyncClient(timeout=timeout) as client:
        try:
            r = await client.post(url, json=payload or {}, headers=api_headers())
        except httpx.RequestError as e:
            return False, {"error": f"Gagal konek ke API: {e}"}, 0
    try:
        data = r.json()
    except Exception:
        data = {"raw": r.text}
    ok = r.is_success and data.get("success", True) is not False
    # API ini kadang return success:true, kadang tanpa field success tapi 200
    if r.is_success and "success" not in data:
        ok = True
    return ok, data, r.status_code

def api_error_msg(data: dict) -> str:
    return (
        data.get("error")
        or data.get("message")
        or data.get("msg")
        or json.dumps(data, indent=2, ensure_ascii=False)[:800]
    )

def format_result(data: dict, email: str) -> str:
    """Tampilkan hasil verify se-rapi mungkin, apapun bentuk JSON dari API."""
    # Cari field-field umum secara rekursif
    flat = {}
    def walk(obj, prefix=""):
        if isinstance(obj, dict):
            for k, v in obj.items():
                if isinstance(v, (dict, list)):
                    walk(v, prefix + k + ".")
                else:
                    flat[(prefix + k).lower()] = v
        elif isinstance(obj, list):
            for i, v in enumerate(obj):
                walk(v, prefix + str(i) + ".")
    walk(data)

    def pick(*keys):
        for k in flat:
            for want in keys:
                if want in k:
                    return flat[k]
        return None

    status = pick("status", "premium", "plan", "subscription")
    expires = pick("expire", "expiry", "validuntil", "valid_until", "enddate")
    token = pick("idtoken", "id_token", "accesstoken", "refresh")
    uid = pick("uid", "localid", "userid")

    lines = [
        "✅ *CLAIM BERHASIL!*",
        "",
        f"📧 Email: `{email}`",
        "👑 Status: *PREMIUM\\_ACTIVE*",
        "⏳ Durasi: *1 Tahun (365 hari)*",
    ]
    if status and str(status).lower() not in ("premium_active",):
        lines.append(f"📌 Detail Status: `{status}`")
    if expires:
        lines.append(f"📅 Expires: `{expires}`")
    if uid:
        lines.append(f"🆔 UID: `{uid}`")
    if token:
        t = str(token)
        lines.append(f"🔑 Token: `{t[:40]}...`")

    lines += [
        "",
        "Sekarang login di aplikasi Alight Motion pakai email di atas.",
        "Kalau belum muncul Pro, tutup & buka lagi aplikasinya.",
    ]

    # Kalau struktur API beda total, lampirkan JSON biar user bisa cek
    if not (status or expires or uid):
        raw = json.dumps(data, indent=2, ensure_ascii=False)[:1200]
        lines += ["", "Detail dari API:", f"```json\n{raw}\n```"]

    return "\n".join(lines)

# ---------- Keyboards ----------

def owner_button():
    if OWNER_USERNAME:
        return InlineKeyboardButton("👑 Owner", url=f"https://t.me/{OWNER_USERNAME}")
    if OWNER_ID:
        return InlineKeyboardButton("👑 Owner", url=f"tg://user?id={OWNER_ID}")
    return InlineKeyboardButton("👑 Owner", callback_data="owner")

def main_menu():
    return InlineKeyboardMarkup([
        [InlineKeyboardButton("🚀 Claim Pro 1 Tahun", callback_data="claim")],
        [owner_button(), InlineKeyboardButton("❓ Bantuan", callback_data="help")],
    ])

# ---------- Handlers ----------

async def start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    text = (
        "👋 *Bot Claim Alight Motion Pro 1 Tahun*\n\n"
        "Alurnya gampang:\n"
        "1️⃣ Kirim email kamu\n"
        "2️⃣ Magic link dikirim ke email itu\n"
        "3️⃣ Buka email, copy magic link-nya, paste ke bot\n"
        "4️⃣ Pro 1 tahun langsung aktif ✅\n\n"
        "Pilih menu di bawah:"
    )
    if update.message:
        await update.message.reply_text(text, parse_mode="Markdown", reply_markup=main_menu())
    elif update.callback_query:
        await update.callback_query.edit_message_text(text, parse_mode="Markdown", reply_markup=main_menu())
    return ConversationHandler.END

async def help_cmd(update: Update, context: ContextTypes.DEFAULT_TYPE):
    text = (
        "❓ *Bantuan*\n\n"
        "*/claim* - Mulai claim (kirim email → paste magic link)\n"
        "*/owner* - Hubungi owner bot\n"
        "*/cancel* - Batalkan proses yang lagi jalan\n\n"
        "*Magic link di mana?*\n"
        "Cek Inbox / Spam email kamu, dari *Alight Creative*.\n"
        "Klik link-nya? *Jangan dulu* - copy link-nya (tekan lama → Salin URL) lalu paste ke bot.\n"
        "Biasanya link mengandung `oobCode=...`\n\n"
        "*Link expired?* Ulangi /claim pakai email yang sama."
    )
    target = update.message or update.callback_query.message
    await target.reply_text(text, parse_mode="Markdown")

# ----- Flow Claim -----

async def claim_start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    if query:
        await query.answer()
        await query.message.reply_text(
            "📧 *Kirim email kamu*\n\nContoh: `namakamu@gmail.com`\n\n"
            "Magic link akan dikirim ke email ini, jadi pastikan aktif & bisa dibuka.",
            parse_mode="Markdown",
        )
    else:
        await update.message.reply_text(
            "📧 *Kirim email kamu*\n\nContoh: `namakamu@gmail.com`\n\n"
            "Magic link akan dikirim ke email ini, jadi pastikan aktif & bisa dibuka.",
            parse_mode="Markdown",
        )
    return ASK_EMAIL

async def receive_email(update: Update, context: ContextTypes.DEFAULT_TYPE):
    email = update.message.text.strip().lower()

    if not EMAIL_RE.match(email):
        await update.message.reply_text(
            "❌ Email tidak valid. Coba lagi ya.\nContoh: `namakamu@gmail.com`",
            parse_mode="Markdown",
        )
        return ASK_EMAIL

    context.user_data["email"] = email
    msg = await update.message.reply_text(f"⏳ Mengirim magic link ke `{email}`...", parse_mode="Markdown")

    ok, data, code = await api_post("/api/send-link", {"email": email})

    if not ok:
        await msg.edit_text(
            f"❌ *Gagal kirim magic link* (HTTP {code})\n\n{api_error_msg(data)}\n\n"
            "Cek lagi emailnya, atau ulangi dengan /claim\n"
            "Kalau error-nya soal API Key, owner bot harus klaim key dulu di am-api-service.vercel.app/docs",
            parse_mode="Markdown",
        )
        return ConversationHandler.END

    await msg.edit_text(
        f"✅ *Magic link terkirim!*\n\n"
        f"📬 Cek Inbox (dan Spam) di `{email}`\n"
        f"Dari: Alight Creative\n\n"
        f"👉 *Copy link di email itu, lalu paste ke sini.*\n"
        f"Tekan lama link-nya → Salin URL → paste di chat ini.\n\n"
        f"Ketik /cancel kalau mau batal.",
        parse_mode="Markdown",
    )
    return ASK_MAGIC_LINK

async def receive_magic_link(update: Update, context: ContextTypes.DEFAULT_TYPE):
    magic_link = update.message.text.strip()
    email = context.user_data.get("email")

    if not email:
        await update.message.reply_text("Sesi habis. Mulai lagi dengan /claim")
        return ConversationHandler.END

    # Ambil URL pertama kalau user paste teks campur
    m = re.search(r"https?://\S+", magic_link)
    if m:
        magic_link = m.group(0)

    if "oobCode" not in magic_link and "alight" not in magic_link.lower() and "firebase" not in magic_link.lower():
        await update.message.reply_text(
            "⚠️ Itu kayaknya bukan magic link Alight Motion.\n"
            "Magic link yang benar biasanya panjang & ada `oobCode=...` di dalamnya.\n\n"
            "Copy ulang link dari email, lalu paste lagi ke sini:",
        )
        return ASK_MAGIC_LINK

    msg = await update.message.reply_text("⏳ Memverifikasi magic link & mengaktifkan Pro 1 tahun...")

    ok, data, code = await api_post("/api/verify-link", {
        "email": email,
        "magicLink": magic_link,
    }, timeout=45)

    if not ok:
        await msg.edit_text(
            f"❌ *Verifikasi gagal* (HTTP {code})\n\n{api_error_msg(data)}\n\n"
            "Penyebab umum:\n"
            "• Link sudah dipakai / expired → ulangi /claim\n"
            "• Email tidak sama dengan yang menerima link\n"
            "• Link terpotong saat copy → copy full URL",
            parse_mode="Markdown",
        )
        return ConversationHandler.END

    await msg.edit_text(format_result(data, email), parse_mode="Markdown")
    context.user_data.clear()
    return ConversationHandler.END

async def cancel(update: Update, context: ContextTypes.DEFAULT_TYPE):
    context.user_data.clear()
    await update.message.reply_text("❌ Proses dibatalkan. Ketik /start untuk mulai lagi.")
    return ConversationHandler.END

async def owner_cmd(update: Update, context: ContextTypes.DEFAULT_TYPE):
    # Fallback kalau OWNER_USERNAME / OWNER_ID belum diisi di .env
    text = (
        f"👑 *{OWNER_NAME}*\n\n"
        "Owner belum mengatur username Telegram di bot ini.\n"
        "Isi `OWNER_USERNAME=username_kamu` (tanpa @) di file `.env`, lalu restart bot."
    )
    if update.callback_query:
        await update.callback_query.answer()
        await update.callback_query.message.reply_text(text, parse_mode="Markdown")
    elif update.message:
        if OWNER_USERNAME:
            await update.message.reply_text(
                f"👑 Owner: @{OWNER_USERNAME}",
                reply_markup=InlineKeyboardMarkup([[owner_button()]]),
            )
        else:
            await update.message.reply_text(text, parse_mode="Markdown")

async def callback_router(update: Update, context: ContextTypes.DEFAULT_TYPE):
    q = update.callback_query
    if q.data == "help":
        await q.answer()
        await help_cmd(update, context)
    elif q.data == "owner":
        await owner_cmd(update, context)

async def error_handler(update: object, context: ContextTypes.DEFAULT_TYPE):
    logger.exception("Error", exc_info=context.error)

# ---------- Main ----------

def main():
    if not BOT_TOKEN:
        raise SystemExit("❌ BOT_TOKEN belum diisi di .env - ambil dari @BotFather")
    if not AM_API_KEY:
        raise SystemExit("❌ AM_API_KEY belum diisi di .env - klaim gratis di https://am-api-service.vercel.app/docs")

    app = Application.builder().token(BOT_TOKEN).build()

    conv = ConversationHandler(
        entry_points=[
            CommandHandler("claim", claim_start),
            CallbackQueryHandler(claim_start, pattern="^claim$"),
        ],
        states={
            ASK_EMAIL: [MessageHandler(filters.TEXT & ~filters.COMMAND, receive_email)],
            ASK_MAGIC_LINK: [MessageHandler(filters.TEXT & ~filters.COMMAND, receive_magic_link)],
        },
        fallbacks=[CommandHandler("cancel", cancel)],
        allow_reentry=True,
    )

    app.add_handler(CommandHandler("start", start))
    app.add_handler(CommandHandler("help", help_cmd))
    app.add_handler(CommandHandler("owner", owner_cmd))
    app.add_handler(conv)
    app.add_handler(CallbackQueryHandler(callback_router, pattern="^(help|owner)$"))
    app.add_error_handler(error_handler)

    print("🤖 Bot Alight Motion Claim berjalan...")
    app.run_polling(allowed_updates=Update.ALL_TYPES)

if __name__ == "__main__":
    main()
