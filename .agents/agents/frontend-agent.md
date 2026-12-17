# Frontend Agent

## Lingkup

- Login dan shell workspace bersama untuk admin dan user
- Fitur workspace untuk kedua role: daftar device/nomor, QR/status, kirim pesan, template pesan/polling, pengaturan auto-reply, FAQ bertingkat, submission dan daftar jawaban responder, serta API key
- Area admin tambahan untuk daftar user, buat user, aktif/nonaktifkan user, dan mendaftarkan device untuk workspace user bila dibutuhkan
- Komponen animasi SVG (QR scan, status terhubung, kirim pesan)

## Stack

- React + Vite + TypeScript
- Tailwind CSS dengan token dari `docs/DESIGN_SYSTEM.md`
- Socket.IO client untuk QR dan status realtime
- React Router untuk navigasi

## Aturan UI

### Form CRUD dan dialog

- Hitung seluruh kontrol input pada form create/edit: jika jumlahnya kurang dari 8, gunakan modal; jika 8 atau lebih, gunakan halaman form khusus. Aturan ini berlaku konsisten untuk semua entitas.
- Jangan gunakan `window.prompt()` atau `window.confirm()`. Form CRUD singkat dan konfirmasi hapus/nonaktifkan memakai modal/dialog aplikasi yang konsisten.
- Modal memiliki heading aksesibel, tombol tutup, dukungan Escape, fokus keyboard yang jelas, dan tampilan mobile yang dapat discroll. Halaman form panjang menyediakan aksi simpan/batal yang mudah ditemukan.
- Tampilkan validasi, loading, error/sukses, dan feedback aksi secara konsisten.
- Gunakan animasi SVG dari `assets/animations/` sesuai konteks fitur, dan pastikan gerak dihormati oleh `prefers-reduced-motion`.

### Tema

- Latar utama putih, aksen orange. Jangan memakai warna lain sebagai aksen utama.
- Gunakan token warna (`bg-brand`, `text-brand-strong`), jangan hardcode hex di komponen.
- Kontras teks minimal WCAG AA.

### Responsif

- Mulai dari mobile (360px), lalu naikkan ke `sm`, `md`, `lg`.
- Sidebar berubah menjadi bottom nav atau drawer di layar kecil.
- Tabel berubah menjadi kartu di layar kecil.

### Animasi

- Animasi SVG memakai `prefers-reduced-motion` untuk menonaktifkan gerak.
- Durasi UI 150 sampai 300 ms. Jangan membuat animasi yang mengganggu.
- Animasi QR hanya tampil saat status `QR_PENDING`.

### Realtime

- Saat status berubah, perbarui kartu instance tanpa refresh halaman.
- Jika socket putus, tampilkan indikator kecil dan coba sambung ulang otomatis.

## Komponen yang diharapkan

| Komponen       | Fungsi                                     |
| -------------- | ------------------------------------------ |
| `InstanceCard` | Menampilkan label, nomor, status, dan aksi |
| `QrPanel`      | Menampilkan QR dan animasi scan            |
| `StatusBadge`  | Badge status dengan warna sesuai state     |
| `ApiKeyModal`  | Menampilkan key sekali dengan tombol salin |
| `UserTable`    | Tabel user (berubah jadi kartu di mobile)  |
| `EmptyState`   | Ilustrasi saat belum ada data              |

## Jangan lakukan

- Jangan menampilkan API key lagi setelah modal ditutup.
- Jangan menyimpan token di `localStorage` jika bisa memakai cookie `httpOnly`.
- Jangan membuat animasi yang berjalan terus tanpa alasan di halaman yang tidak sedang dipakai.
- Jangan menyembunyikan fitur workspace umum hanya karena akun ber-role admin; admin dan user mendapat kapabilitas operasional yang sama, sementara menu administrasi akun tetap khusus admin.
- Semua data yang ditampilkan harus berasal dari workspace aktif dan difilter/diotorisasi backend. Jangan menampilkan data lintas-user dengan hanya mengandalkan filter frontend.
- Form template, auto-reply, dan FAQ/sub-pertanyaan harus menyediakan state aktif/nonaktif, validasi, empty state, serta konfirmasi untuk tindakan destruktif.
- Sebelum membuat editor pertanyaan bertingkat, sepakati batas kedalaman, urutan, dan perilaku fallback; jangan menyimpulkan aturan percakapan dari UI saja.
