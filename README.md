# Bot Telegram - Claim Alight Motion Pro 1 Tahun

Bot untuk creator: user kirim email → magic link masuk ke email → user paste magic link ke bot → Pro 1 tahun aktif.

Pakai REST API: https://am-api-service.vercel.app/docs

## Alur di Bot

```
/start
  └─ 🚀 Claim Pro 1 Tahun
       1. Bot minta email
       2. Bot: POST /api/send-link  {"email": "..."}
       3. User cek email dari Alight Creative, copy magic link
       4. User paste magic link ke bot
       5. Bot: POST /api/verify-link {"email": "...", "magicLink": "..."}
       6. Bot tampilkan: PREMIUM_ACTIVE 1 Tahun ✅

  /cancel -> batalkan proses
```

## Syarat

1. **Bot Token** - chat @BotFather di Telegram → /newbot → copy token
2. **AM API Key** - buka https://am-api-service.vercel.app/docs
   - Wajib follow Saluran WhatsApp di web itu dulu
   - Klik klaim → copy key format `am_live_...`
   - Tanpa key ini API balas `401: API Key diperlukan` (sudah dites)
3. **Button Owner** - di menu utama ada button 👑 Owner di samping Bantuan.
   Isi di `.env`: `OWNER_USERNAME=username_kamu` (tanpa @) - button akan membuka `https://t.me/<username>`.
   Kalau tidak punya username, isi `OWNER_ID=` dengan ID Telegram dari @userinfobot.

## Cara Jalanin

### Di PC / Laptop / VPS / Termux

```bash
cd bot-alightmotion-telegram
pip install -r requirements.txt
cp .env.example .env
# edit .env, isi BOT_TOKEN dan AM_API_KEY
python bot.py
```

### Pakai Docker

```bash
cp .env.example .env
# edit .env dulu
docker build -t am-bot .
docker run -d --env-file .env --name am-bot am-bot
```

Bot harus tetap nyala selama dipakai (polling). Untuk 24 jam, jalanin di VPS / Railway / Render / PC yang selalu on.

## Catatan Penting

- Magic link jangan diklik dulu di email - copy URL-nya, paste ke bot. Kalau sudah diklik/dipakai, link bisa hangus, ulangi /claim.
- Link expired / gagal verify paling sering karena: link terpotong, email beda, atau link sudah dipakai.
- Jangan share file `.env` ke siapa pun - isinya token bot + API key kamu.
- Simpan kerjaan user tidak disimpan bot ini - email hanya dipakai selama proses claim, lalu dihapus dari memori bot (`context.user_data.clear()`).

## Endpoint yang Dipakai

| Fitur | Method | Endpoint | Body / Header |
|---|---|---|---|
| Kirim magic link | POST | `/api/send-link` | `{"email": "..."}` + `x-api-key` |
| Verify / aktivasi Pro | POST | `/api/verify-link` | `{"email": "...", "magicLink": "..."}` + `x-api-key` |
