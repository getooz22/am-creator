# Bot Telegram - Claim Alight Motion Pro 1 Tahun (Node.js)

Versi Node.js dari bot claim. Fitur sama persis dengan versi Python:
user kirim email → magic link masuk ke email → user paste magic link ke bot → Pro 1 tahun aktif.

Pakai REST API: https://am-api-service.vercel.app/docs
Library: Telegraf + native fetch (Node 18+, tanpa axios).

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

Menu lain: 👑 Owner (button) | ❓ Bantuan | /cancel
Tidak ada menu /auto dan /status.
```

## Syarat

1. Node.js 18 ke atas
2. **Bot Token** - chat @BotFather di Telegram → /newbot → copy token
3. **AM API Key** - buka https://am-api-service.vercel.app/docs, follow Saluran WhatsApp dulu, lalu klaim key `am_live_...`
4. **Button Owner** - isi `OWNER_USERNAME=username_kamu` (tanpa @) di `.env`

## Cara Jalanin

```bash
cd bot-alightmotion-telegram-nodejs
npm install
cp .env.example .env
# edit .env, isi BOT_TOKEN, AM_API_KEY, OWNER_USERNAME
npm start
# atau: node bot.js
```

### Pakai Docker

```bash
cp .env.example .env
# edit .env dulu
docker build -t am-bot-node .
docker run -d --env-file .env --name am-bot-node am-bot-node
```

Bot harus tetap nyala selama dipakai (polling). Untuk 24 jam, jalanin di VPS / Railway / Render.

## Endpoint yang Dipakai

| Fitur | Method | Endpoint | Body / Header |
|---|---|---|---|
| Kirim magic link | POST | `/api/send-link` | `{"email": "..."}` + `x-api-key` |
| Verify / aktivasi Pro | POST | `/api/verify-link` | `{"email": "...", "magicLink": "..."}` + `x-api-key` |
