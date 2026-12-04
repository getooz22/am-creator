# Bot Creator Alight Motion 1 Tahun (Node.js)

Bot Telegram claim Alight Motion Pro 1 tahun menggunakan Node.js:
user mengirim email, magic link masuk ke email, user menempel magic link ke bot, lalu Pro 1 tahun aktif.

Menggunakan REST API: https://am-api-service.vercel.app/docs
Library: Telegraf dan native fetch (Node 18 ke atas, tanpa axios).

## Alur di bot

```
/start
  - Create
      1. Bot meminta email
      2. Bot: POST /api/send-link  {"email": "..."}
      3. User mengecek email dari Alight Creative, lalu menyalin magic link
      4. User menempel magic link ke bot
      5. Bot: POST /api/verify-link {"email": "...", "magicLink": "..."}
      6. Bot menampilkan: Premium aktif, 1 tahun

Menu lain: Owner (tombol) dan Panduan (tombol).
Tidak ada menu /auto dan /status.
```

## Animasi proses

Pada saat bot sedang bekerja, pesan proses tampil sebagai animasi. Pesan yang sama diedit setiap 800 ms dengan bar yang terisi dari 0% sampai 100% secara berulang, sampai API selesai menjawab. Animasi ini tampil pada dua langkah:

1. Pada saat bot mengirim magic link ke email.
2. Pada saat bot membuat akun dan mengaktifkan Pro 1 tahun setelah magic link ditempel.

Begitu proses selesai, animasi berhenti dan pesan yang sama langsung berubah menjadi hasil akhir, misalnya Magic link terkirim atau Claim berhasil.

## Notif channel

Setiap akun yang berhasil dibuat juga dilaporkan ke channel Telegram, agar owner bisa memantau akun yang sudah jadi. Isi notifnya adalah email akun, paket Alight Motion Pro, status Premium aktif, durasi 1 tahun, user Telegram yang membuat, dan waktu pembuatan. Email di notif channel ditampilkan dalam keadaan tersensor, hanya 2 huruf pertama yang terlihat, contohnya `na***@gmail.com`. Email lengkap tetap tampil di pesan hasil claim yang diterima user yang membuat akun.

Cara mengaturnya:

1. Buat channel Telegram, lalu tambahkan bot sebagai admin di channel tersebut.
2. Isi `NOTIF_CHANNEL_ID` di `.env` dengan ID channel (contoh: `-1001234567890`) atau username channel apabila channel bersifat publik (contoh: `@namachannel`).
3. Jalankan ulang bot. Setiap claim yang berhasil setelah itu akan langsung terkirim sebagai pesan di channel.

Untuk mendapatkan ID channel, teruskan (forward) salah satu pesan dari channel ke bot pemeriksa ID seperti @userinfobot, atau buka channel lewat Telegram Web dan lihat angka di alamatnya. Apabila `NOTIF_CHANNEL_ID` dikosongkan, notif tidak dikirim dan bot berjalan seperti biasa.

## Tombol Batalkan

Pembatalan proses hanya menggunakan tombol, tidak menggunakan perintah /cancel.
Tombol Batalkan muncul pada saat bot meminta email dan pada saat bot menunggu magic link ditempel. Apabila tombol tersebut ditekan, sesi proses yang sedang berjalan langsung dibatalkan dan user dapat mulai lagi dari /start.

Di dalam pesan Panduan tidak ada tombol Batalkan. Tombol di Panduan bertuliskan Back, dan apabila ditekan user kembali ke menu awal.

## Statistik bot

Pada pesan /start, bot menampilkan statistik tepat di bawah tulisan Information. Hanya judul Bot Creator Alight Motion 1 Tahun yang dibuat dengan tag blockquote HTML, sehingga Telegram menampilkannya sebagai label dengan garis warna di sisi kiri. Tulisan Information tampil sebagai teks biasa tanpa warna.

Semua judul pesan lain juga memakai label berwarna yang sama, yaitu Panduan, Magic link ada di mana, Kirim email kamu, Magic link terkirim, Gagal kirim magic link, Verifikasi gagal, dan Claim berhasil:

```
Bot Creator Alight Motion 1 Tahun (label berwarna)

Information
Total user: 0
Developer: @mello088
```

Total user adalah jumlah user unik yang pernah berinteraksi dengan bot, dihitung berdasarkan ID Telegram dan dicatat satu kali untuk setiap user. Data user disimpan di `data/users.json` agar totalnya tidak hilang saat bot dimulai ulang. Nama developer diambil dari `OWNER_USERNAME` di `.env`.

## Tombol berubah di tempat

Semua tombol mengubah pesan yang sama di tempat melalui `editMessageText`, tidak membuat pesan baru di bawahnya. Contohnya, tombol Create mengubah pesan menu awal menjadi permintaan email, tombol Panduan mengubah pesan yang sama menjadi isi panduan, tombol Back mengubahnya kembali menjadi menu awal, dan tombol Batalkan mengubahnya kembali menjadi menu awal sambil menampilkan keterangan bahwa proses dibatalkan.

## Menu di kiri bawah

Bot mendaftarkan daftar perintah ke Telegram melalui `setMyCommands`, sehingga tombol biru bertuliskan Menu muncul di kiri bawah kolom chat. Isi menu tersebut hanya satu perintah:

| Perintah | Keterangan |
|---|---|
| `/start` | Mulai bot dan tampilkan menu utama |

Perintah lain seperti `/owner` dan `/help` tetap dapat diketik manual, tetapi tidak ditampilkan di menu ini.

Menu ini tampil untuk semua user setelah bot dijalankan. Apabila menu belum muncul, tutup lalu buka kembali chat bot, atau mulai ulang bot agar daftar perintah terdaftar ulang.

## Syarat

1. Node.js versi 18 ke atas.
2. Token bot: chat @BotFather di Telegram, ketik /newbot, lalu salin tokennya.
3. Kunci API (`AM_API_KEY`): buka https://am-api-service.vercel.app/docs, ikuti saluran WhatsApp terlebih dahulu, lalu klaim key `am_live_...`.
4. Tombol Owner: isi `OWNER_USERNAME=mello088` (tanpa @) di `.env`.
5. Notif channel (opsional): isi `NOTIF_CHANNEL_ID` di `.env` dan jadikan bot admin di channel tersebut.

## Cara menjalankan

```bash
npm install
cp .env.example .env
# Edit .env, isi BOT_TOKEN, AM_API_KEY, dan OWNER_USERNAME
npm start
# atau: node bot.js
```

### Menggunakan Docker

```bash
cp .env.example .env
# Edit .env terlebih dahulu
docker build -t am-bot-node .
docker run -d --env-file .env --name am-bot-node am-bot-node
```

Bot harus tetap menyala selama dipakai (polling). Untuk berjalan 24 jam, jalankan di VPS, Railway, atau Render.

## Endpoint yang dipakai

| Fitur | Method | Endpoint | Body atau header |
|---|---|---|---|
| Kirim magic link | POST | `/api/send-link` | `{"email": "..."}` dan `x-api-key` |
| Verifikasi dan aktivasi Pro | POST | `/api/verify-link` | `{"email": "...", "magicLink": "..."}` dan `x-api-key` |
