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

## Banner tampilan awal

File banner `banner.png` (ukuran 1280x720) ditaruh satu folder dengan `bot.js`. Apabila file tersebut ada, perintah /start mengirim foto banner dengan teks awal sebagai caption di bawahnya, lengkap dengan tombol Create, Owner, dan Panduan. Apabila file tersebut tidak ada, /start mengirim teks awal seperti biasa.

Catatan: file gambar tidak bisa diunggah ke repo ini melalui Muse, jadi `banner.png` perlu ditambahkan secara manual, misalnya melalui tombol Add file lalu Upload files di halaman repo GitHub, atau cukup ditaruh di folder bot apabila bot dijalankan dari komputer sendiri.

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

Semua tombol mengubah pesan yang sama di tempat, tidak membuat pesan baru di bawahnya. Pada pesan teks perubahan dilakukan melalui `editMessageText`, sedangkan pada pesan foto banner perubahan dilakukan melalui `editMessageCaption` sehingga banner tetap tampil di bagian atas. Contohnya, tombol Create mengubah pesan menu awal menjadi permintaan email, tombol Panduan mengubah pesan yang sama menjadi isi panduan, tombol Back mengubahnya kembali menjadi menu awal, dan tombol Batalkan mengubahnya kembali menjadi menu awal sambil menampilkan keterangan bahwa proses dibatalkan.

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

## Mengatasi error ECONNRESET

Error `ECONNRESET` pada saat memanggil `getMe` berarti koneksi ke server Telegram terputus. Penyebabnya hampir selalu jaringan, bukan kode bot, misalnya koneksi internet tidak stabil atau jaringan yang dipakai membatasi akses ke `api.telegram.org`.

Bot sudah dilengkapi percobaan ulang otomatis: apabila koneksi gagal pada saat dijalankan, bot mencoba lagi setiap 5 detik sampai berhasil. Apabila error terus berulang, ganti jaringan (misalnya dari wifi ke data seluler) atau gunakan VPN, lalu jalankan ulang bot.

## Endpoint yang dipakai

| Fitur | Method | Endpoint | Body atau header |
|---|---|---|---|
| Kirim magic link | POST | `/api/send-link` | `{"email": "..."}` dan `x-api-key` |
| Verifikasi dan aktivasi Pro | POST | `/api/verify-link` | `{"email": "...", "magicLink": "..."}` dan `x-api-key` |
