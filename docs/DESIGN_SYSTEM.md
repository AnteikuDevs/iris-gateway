# Design System

Tujuan: tampilan modern, elegan, dan bersih dengan nuansa putih dan orange.

## Prinsip

1. **Lapang.** Banyak ruang kosong, tidak padat.
2. **Hangat tapi profesional.** Orange sebagai aksen, bukan latar besar.
3. **Jelas.** Status dan aksi utama selalu terlihat.
4. **Responsif dari mobile.** Desain dimulai dari layar 360px.

## Warna

| Token       | Hex       | Pakai untuk                 |
| ----------- | --------- | --------------------------- |
| `white`     | `#FFFFFF` | Latar utama, kartu          |
| `brand-50`  | `#FFF7ED` | Latar panel, area highlight |
| `brand-100` | `#FFEDD5` | Hover ringan, badge netral  |
| `brand-200` | `#FED7AA` | Border aktif                |
| `brand-500` | `#F97316` | Tombol utama, ikon aksen    |
| `brand-600` | `#EA580C` | Hover tombol utama          |
| `brand-700` | `#C2410C` | Teks aksen di latar putih   |
| `ink-900`   | `#1F2937` | Judul                       |
| `ink-600`   | `#4B5563` | Teks isi                    |
| `ink-400`   | `#9CA3AF` | Placeholder, teks sekunder  |
| `success`   | `#16A34A` | Status READY                |
| `danger`    | `#DC2626` | Status ERROR, tombol hapus  |

Proporsi: sekitar 70% putih, 20% netral, 10% orange.

## Status badge

| Status                                        | Warna             |
| --------------------------------------------- | ----------------- |
| `READY`                                       | hijau (`success`) |
| `QR_PENDING`, `INITIALIZING`, `AUTHENTICATED` | orange            |
| `DISCONNECTED`                                | abu (`ink-400`)   |
| `ERROR`                                       | merah (`danger`)  |

## Tipografi

- Font: **Inter** untuk teks, **Plus Jakarta Sans** untuk judul (opsional).
- Skala: 12, 14, 16, 20, 24, 32 px.
- Tebal: 400 (isi), 500 (label), 600 (judul kartu), 700 (judul halaman).

## Spacing dan bentuk

- Kelipatan 4 px.
- Radius kartu: `rounded-2xl` (16px). Tombol: `rounded-xl`.
- Shadow lembut: `shadow-soft` (lihat `.agents/skills/design-tokens.md`).
- Border tipis `ink-200` atau `brand-100`.

## Responsif

| Breakpoint | Lebar    | Layout                               |
| ---------- | -------- | ------------------------------------ |
| Default    | < 640px  | Satu kolom, bottom nav, kartu tumpuk |
| `md`       | ≥ 768px  | Sidebar kecil, dua kolom kartu       |
| `lg`       | ≥ 1024px | Sidebar penuh, tabel terlihat        |

## Komponen dasar

- **Tombol utama:** latar `brand-500`, teks putih, hover `brand-600`, fokus ring `brand-200`.
- **Tombol sekunder:** latar putih, border `brand-200`, teks `brand-700`.
- **Input:** border `ink-200`, fokus border `brand-500`.
- **Kartu instance:** nomor besar, badge status di pojok kanan atas, tombol aksi di bawah.

## Form CRUD dan modal

- Form create/edit dengan kurang dari 8 kontrol input ditampilkan dalam modal. Jika memiliki 8 input atau lebih, gunakan halaman form khusus.
- Dialog memiliki backdrop lembut, heading dan deskripsi yang jelas, tombol tutup, aksi simpan/batal yang konsisten, dan tetap nyaman dipakai pada layar 360px.
- Dukung Escape, backdrop click, fokus keyboard yang terlihat, dan focus trap. Jangan gunakan `window.prompt()` atau `window.confirm()`.
- Konfirmasi penghapusan/nonaktifkan memakai dialog terpisah dan menyebutkan dampak tindakan.
- Animasi SVG digunakan sebagai aksen kontekstual, bukan dekorasi berulang tanpa tujuan. Selalu hormati `prefers-reduced-motion`.

## Animasi

| Animasi                     | Durasi      | Kapan                      |
| --------------------------- | ----------- | -------------------------- |
| Fade + slide (kartu muncul) | 200 ms      | Saat data dimuat           |
| Pulse logo                  | 2.4 s, loop | Splash dan halaman login   |
| Scan line QR                | 2 s, loop   | Status `QR_PENDING`        |
| Check draw                  | 600 ms      | Berhasil terhubung         |
| Message fly                 | 1.2 s       | Setelah tombol "Kirim uji" |

Semua animasi dinonaktifkan jika pengguna mengaktifkan `prefers-reduced-motion`.

## Aksesibilitas

- Kontras teks minimal 4.5:1 (WCAG AA).
- Semua ikon interaktif punya `aria-label`.
- Navigasi keyboard lengkap dengan fokus terlihat.
- Status tidak hanya diwakili warna. Gunakan teks atau ikon juga.
