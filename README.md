# IRIS WIGA

**Integrated Relay & Instant Services** — dashboard multi-user untuk mengelola sesi WhatsApp (whatsapp-web.js) dengan API pengiriman pesan yang dilindungi API key.

## Fitur

- Login admin, admin membuat akun user
- Setiap user punya sesi WhatsApp sendiri, maksimal 2 nomor
- QR realtime dan status instance
- API key per user dengan endpoint `POST /api/v1/messages/send`
- Tampilan responsif bertema putih-orange dengan animasi SVG

## Menjalankan project

Gunakan Node.js 20 (lihat `.nvmrc`).

```bash
git clone <repo-anda> wa-gateway
cd wa-gateway
# Windows PowerShell: Copy-Item .env.example .env
# macOS/Linux: cp .env.example .env
# Isi ADMIN_USERNAME, ADMIN_PASSWORD (minimal 6 karakter), dan SESSION_SECRET (minimal 32 karakter).
npm install
npx prisma migrate dev --schema apps/server/prisma/schema.prisma --name init
npm run seed
npm run dev
```

Buka `http://localhost:5173`.

Login awal memakai kredensial `ADMIN_USERNAME` dan `ADMIN_PASSWORD` pada `.env`. Driver default adalah `mock`; untuk menjalankan sesi WhatsApp asli set `WA_DRIVER=real` setelah menyiapkan Chromium dan volume sesi. Endpoint API key baru aktif setelah instance mock mencapai status READY.

`npm run seed` menyiapkan contoh template dengan parameter (`{{name}}`, `{{description}}`), aturan auto-reply, dan alur percakapan bertingkat di semua workspace yang sudah ada. Seed aman dijalankan ulang dan tidak mengganti password admin yang sudah dibuat. Auto-reply global tetap nonaktif; aktifkan dari dashboard dan gunakan `WA_DRIVER=real` untuk menerima chat WhatsApp nyata.

Perintah validasi:

```bash
npm run lint
npm test
npm run build
```

Smoke test integrasi di `scripts/smoke-test.sh` memerlukan server berjalan, Bash, `curl`, dan environment `ADMIN_PASSWORD`.

## Contoh penggunaan API

```bash
curl -X POST https://domain-anda.com/api/v1/messages/send \
  -H "X-API-Key: wag_live_xxxxxxxxxxxxxxxxxxxxxxxx" \
  -H "Content-Type: application/json" \
  -d '{"phone":"081234567890","message":"Halo, pesanan #1234 sudah kami terima."}'
```

## Dokumentasi

| Dokumen | Isi |
|---|---|
| [`.agents/AGENTS.md`](.agents/AGENTS.md) | Panduan untuk AI coding agent |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Arsitektur dan alur data |
| [`docs/API.md`](docs/API.md) | Kontrak endpoint dan kode error |
| [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) | Warna, tipografi, komponen, animasi |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Model ancaman dan aturan keamanan |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Panduan deploy dengan Docker |

## Logo & animasi

| File | Keterangan |
|---|---|
| `assets/logo.png` | Logo kampus yang dipakai di dashboard |
| `assets/animations/` | Animasi QR, status terhubung, dan kirim pesan |

## Peringatan

Library whatsapp-web.js tidak resmi. Gunakan untuk notifikasi transaksional, patuhi aturan WhatsApp, dan jangan dipakai untuk spam.

## Lisensi

Tentukan sendiri.
