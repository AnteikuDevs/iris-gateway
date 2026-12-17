# Keamanan

## Model ancaman singkat

| Ancaman                    | Dampak                                               | Mitigasi                                                                             |
| -------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Password admin bocor       | Akses penuh ke semua user                            | Hash argon2, rate limit login, opsi 2FA di tahap berikutnya                          |
| API key bocor              | Orang lain bisa mengirim pesan atas nama nomor      | Hash key di database, scope per device, bisa dicabut, batas per key/perangkat        |
| Session WhatsApp dicuri    | Akun WA bisa diambil alih                            | Volume terenkripsi, izin file `700`, akses server dibatasi                           |
| Spam dari sistem eksternal | Nomor kena banned                                    | Jeda antar pesan, batas harian, validasi konten                                      |
| Akses antar workspace      | Akun melihat device/template/rule/log workspace lain | Setiap query dan job wajib filter identitas owner kanonis, uji otorisasi lintas-role |
| XSS di dashboard           | Pencurian sesi                                       | React escaping, CSP ketat, cookie `httpOnly`                                         |

## Autentikasi

- **Admin dan user** login lewat `POST /api/auth/login`.
- Password di-hash dengan **argon2id** (atau bcrypt cost â‰¥ 12).
- Setelah login, server membuat cookie `httpOnly`, `Secure`, `SameSite=Strict` dengan masa berlaku 12 jam.
- Logout menghapus sesi dari database.
- Tidak ada registrasi publik. User hanya dibuat oleh admin.

## Isolasi workspace

- Admin dan user sama-sama menggunakan fitur operasional (device, pesan, template, auto-reply, FAQ/sub-pertanyaan, API key) dalam workspace kanonis yang terikat pada identitas pemiliknya.
- Hak admin untuk mengelola akun tidak memberi akses implisit ke data workspace user. Jika admin mendaftarkan device untuk user, owner device adalah workspace user tersebut dan event QR/status hanya dikirim ke user itu.
- Semua query, update, delete, antrean, pemulihan sesi, auto-reply, dan API key harus membawa owner/workspace scope dari principal terautentikasi, bukan dari input yang dipercaya begitu saja.
- Model `Workspace` memisahkan owner lintas-role dari data operasional. Jangan memakai `admin.id` sebagai `user_id` atau menempatkan data admin pada user lain.

## API key

- Format key baru: `iris-` + 32 karakter acak heksadesimal + `-wiga` (`crypto.randomBytes`).
- SHA-256 hash digunakan untuk autentikasi. Nilai token juga disimpan sebagai ciphertext AES-256-GCM agar pengguna workspace dapat menyalin ulang token aktif kapan saja; plaintext hanya dikembalikan melalui endpoint reveal terautentikasi dan terscope ke workspace.
- Jangan mengirim ciphertext ke frontend atau mencatat plaintext ke log. Kunci enkripsi diturunkan dari `SESSION_SECRET`; jaga nilai tersebut tetap konsisten agar token tersimpan tetap dapat dibuka.
- Ada prefix 8 karakter pertama yang disimpan untuk identifikasi di dashboard.
- Setiap key terikat ke satu device dalam workspace pemilik; endpoint pesan, status pesan, dan daftar device tidak dapat melintasi ikatan tersebut.
- Bisa dicabut kapan saja. Key yang dicabut langsung ditolak.
- Perbandingan memakai `crypto.timingSafeEqual`.

## Rate limit

| Target                         | Batas                                |
| ------------------------------ | ------------------------------------ |
| `POST /api/auth/login`         | 5 percobaan per 15 menit per IP      |
| `POST /api/v1/messages/send`   | 60 request per menit per API key     |
| Pengiriman harian per instance | Dikonfigurasi (contoh: 500 per hari) |

## Session WhatsApp

- Setiap instance punya folder sendiri, misalnya `/data/sessions/<instanceId>`.
- Folder hanya bisa dibaca oleh proses server (`chmod 700`).
- Jangan commit folder ini. Tambahkan ke `.gitignore`:

```gitignore
.wwebjs_auth/
.wwebjs_cache/
data/sessions/
.env
```

- Backup sesi dienkripsi jika disimpan di luar server.

## Konfigurasi dan rahasia

- Semua rahasia lewat environment variable, bukan hardcode.
- Contoh `.env.example` (tanpa nilai asli):

```env
NODE_ENV=production
PORT=3000
DATABASE_URL=
SESSION_SECRET=
WA_SESSION_DIR=/data/sessions
PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
CORS_ORIGIN=https://dashboard.domain-anda.com
```

## HTTP header

Gunakan `helmet` dengan:

- `Content-Security-Policy` yang membatasi sumber script ke domain sendiri
- `Strict-Transport-Security`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: no-referrer`

## Validasi input

- Semua body divalidasi dengan schema (Zod/Joi).
- Batas panjang: `phone` maksimal 20 karakter, `message` maksimal 4096 karakter.
- Output ke dashboard di-escape. Jangan pakai `dangerouslySetInnerHTML`.

## Logging

- Log mencatat: waktu, user ID, endpoint, status, dan IP.
- Log **tidak boleh** berisi password, API key, isi pesan lengkap, atau file session.
- Simpan log admin (buat user, nonaktifkan user, cabut key) sebagai audit trail.

## Checklist sebelum produksi

- [ ] HTTPS aktif dengan sertifikat valid
- [ ] `.env` tidak ada di repository
- [ ] Folder session ada di volume terpisah dengan backup
- [ ] Rate limit aktif
- [ ] Password admin awal sudah diganti
- [ ] Uji otorisasi: user A tidak bisa mengakses instance user B
- [ ] Chromium berjalan dengan user non-root

## Auto-reply dan FAQ

- Setiap rule, setting, FAQ, event masuk, antrean balasan, dan konteks menu harus dibatasi ke workspace pemilik device.
- Polling dan pilihan polling harus dibaca, diubah, dipilih untuk rule, dan dihapus dalam scope workspace yang sama. Jangan mengirim `pollId` dari workspace lain.
- Form submission dan rekaman jawaban termasuk data responder; seluruh akses wajib workspace-scoped, tidak boleh disalin ke log aplikasi, dan form yang dipakai rule/rekaman tidak dapat dihapus melalui CRUD biasa.
- Alur responder mendukung submenu pada kedalaman berapa pun dan mencegah siklus parent. Pilihan menu in-memory memiliki TTL 15 menit dan dipisahkan berdasarkan workspace/device/pengirim.
- Pesan dari akun sendiri tidak boleh memicu auto-reply; seluruh balasan harus melewati queue, daily limit, dan pencatatan log.
- Penerimaan pesan masuk hanya tersedia ketika WA_DRIVER=real; jangan pernah menganggap mock sebagai koneksi WhatsApp yang aktif.
