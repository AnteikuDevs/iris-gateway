# AGENTS.md

Panduan untuk AI coding agent (Claude Code, Cursor, Copilot, Codex, dll.) yang bekerja di repository **WA Gateway**.

## 1. Tentang project

WA Gateway adalah dashboard multi-user untuk mengelola sesi WhatsApp berbasis **whatsapp-web.js (wwebjs)**.

- **Admin** login, mengelola akun, dan juga menggunakan workspace WA Gateway seperti user.
- Setiap akun yang aktif (admin maupun user) dapat mengelola device/instance WhatsApp miliknya sendiri, mengirim pesan, membuat template/polling, mengatur auto-reply, menyusun FAQ bertingkat, dan mengumpulkan jawaban responder lewat submission.
- Aset operasional (termasuk poll, form submission, dan jawaban responder) harus terisolasi per pemilik/workspace; admin tidak boleh menumpangkan asetnya pada akun user lain.
- Setiap workspace memiliki instance/sesi WhatsApp maksimal **2 nomor**.
- Pengiriman tersedia dari dashboard maupun API REST yang dilindungi API key.
- Tampilan: modern, elegan, responsif, tema **putih-orange**.

Baca juga:

- `docs/ARCHITECTURE.md` untuk struktur sistem
- `docs/API.md` untuk kontrak endpoint
- `docs/DESIGN_SYSTEM.md` untuk aturan visual
- `docs/SECURITY.md` untuk aturan keamanan

## 2. Struktur repository

```
wa-gateway/
├── .agents/            # instruksi untuk AI agent (file ini)
├── apps/
│   ├── server/         # Node.js + Express + wwebjs
│   └── web/            # React + Vite + Tailwind
├── assets/animations/  # SVG animasi (QR, status, kirim pesan)
├── docs/               # dokumentasi manusia
└── docker-compose.yml
```

## 3. Perintah umum

```bash
# Install dependensi
npm install

# Jalankan backend (dev)
npm run dev -w apps/server

# Jalankan frontend (dev)
npm run dev -w apps/web

# Test
npm test

# Lint dan format
npm run lint
npm run format
```

Jika perintah di atas belum ada di `package.json`, tambahkan dulu sebelum mengandalkannya.

## 4. Aturan umum untuk agent

1. **Baca dulu sebelum menulis.** Cek file yang relevan, pola yang sudah ada, dan dokumen di `docs/`.
2. **Perubahan kecil dan fokus.** Satu PR untuk satu tujuan. Jangan merombak struktur tanpa diminta.
3. **Jangan commit kredensial.** Jangan menulis API key, password, atau file session WhatsApp (`.wwebjs_auth/`, `.wwebjs_cache/`) ke repository.
4. **Jangan mengubah kontrak API** (`/api/v1/*`) tanpa memperbarui `docs/API.md` dan memberi tahu pengguna tentang breaking change.
5. **Tulis test** untuk logika bisnis: normalisasi nomor, batas 2 instance per user, validasi API key.
6. **Gunakan bahasa Indonesia** untuk teks UI dan pesan error yang ditampilkan ke user. Komentar kode dan nama variabel dalam bahasa Inggris.
7. **Jangan menambahkan dependensi baru** tanpa menyebutkan alasannya.
8. **Pola form CRUD:** hitung jumlah kontrol input (field) pada form. Jika kurang dari 8, tampilkan form dalam modal; jika 8 atau lebih, gunakan halaman khusus agar form tetap nyaman digunakan. Berlaku untuk create dan edit. Tindakan hapus/nonaktifkan memakai dialog konfirmasi, bukan `window.confirm()`.
9. **Modal harus aksesibel dan konsisten:** punya judul yang terhubung ke dialog, dapat ditutup dengan Escape dan tombol tutup, fokus tetap jelas, serta layout responsif. Untuk form panjang pada halaman khusus, sediakan aksi simpan/batal yang jelas.
10. **Visual modern-elegan:** gunakan komponen dan token dari design system, state loading/error/sukses yang jelas, serta animasi SVG dari `assets/animations/` pada konteks yang sesuai. Hormati `prefers-reduced-motion`; jangan menambahkan animasi dekoratif yang terus berjalan tanpa tujuan.

## 5. Batasan domain (wajib dijaga)

- Maksimal **2 instance WhatsApp per user**. Cek di service layer, bukan hanya di UI.
- Fitur operasional (device, log pesan, template, auto-reply, FAQ/sub-pertanyaan, dan API key) tersedia untuk admin dan user dan selalu dibatasi ke workspace pemilik.
- Sebelum memperluas skema untuk aset admin, tetapkan identitas pemilik kanonis yang dapat dipakai oleh kedua role. Jangan mengasumsikan `admin.id` adalah `user.id`, jangan menghapus filter tenant, dan jangan mengaitkan aset admin ke user sembarang. Catat keputusan/migrasi di `docs/DECISIONS.md`.
- Hak istimewa admin untuk mengelola akun user tetap terpisah dari fitur workspace umum; user biasa tidak boleh mengakses endpoint admin.
- Nomor telepon **dinormalisasi** ke format internasional (`081...` menjadi `6281...`) sebelum dikirim.
- Sebelum mengirim, panggil pengecekan nomor terdaftar di WhatsApp (`isRegisteredUser`).
- API key divalidasi menggunakan hash SHA-256 dan nilai rahasianya disimpan terenkripsi AES-256-GCM agar pemilik workspace dapat menyalin token aktif kapan saja. Jangan pernah menyimpan plaintext atau mengirim ciphertext ke frontend; endpoint reveal harus membatasi akses ke workspace pemilik dan token aktif.
- Sesi WhatsApp disimpan per instance di folder terpisah dan harus persisten.
- Ada jeda minimum antar pengiriman pesan untuk mengurangi risiko banned. Jangan menghapusnya.

## 6. Agent khusus

Untuk tugas tertentu, baca peran yang sesuai:

| Tugas                                   | Peran                                          |
| --------------------------------------- | ---------------------------------------------- |
| Session manager, endpoint API, database | `agents/backend-agent.md`                      |
| Dashboard, komponen UI, animasi         | `agents/frontend-agent.md`                     |
| Test, review, validasi keamanan         | `agents/qa-agent.md` (opsional; jika tersedia) |

## 7. Skill

Skill adalah panduan teknis yang dipakai ulang lintas tugas:

- `skills/wwebjs-session.md`: siklus hidup sesi WhatsApp
- `skills/design-tokens.md`: cara memakai token warna dan animasi SVG

## 8. Definition of Done

Sebuah perubahan dianggap selesai jika:

- [ ] Kode berjalan dan lolos lint
- [ ] Test untuk logika baru sudah ada dan lulus
- [ ] Tidak ada kredensial atau file session yang ikut ter-commit
- [ ] Dokumentasi di `docs/` ikut diperbarui jika kontrak atau perilaku berubah
- [ ] Tampilan diuji di lebar mobile (360px) dan desktop (1280px)
