# Skill: Design Tokens dan Animasi SVG

Gunakan skill ini ketika menambahkan warna, komponen, atau animasi.

## Token warna (Tailwind)

Tambahkan di `tailwind.config.js`:

```js
module.exports = {
  theme: {
    extend: {
      colors: {
        brand: {
          50:  '#FFF7ED',
          100: '#FFEDD5',
          200: '#FED7AA',
          500: '#F97316',
          600: '#EA580C',
          700: '#C2410C',
        },
        ink: {
          900: '#1F2937',
          600: '#4B5563',
          400: '#9CA3AF',
        },
      },
      boxShadow: {
        soft: '0 10px 30px -12px rgba(234, 88, 12, 0.25)',
      },
    },
  },
};
```

Pemakaian:
- `bg-white` untuk latar utama
- `bg-brand-50` untuk latar panel
- `bg-brand-500 hover:bg-brand-600` untuk tombol utama
- `text-ink-900` untuk judul, `text-ink-600` untuk teks pendukung

## Cara memakai animasi SVG

Simpan file di `assets/animations/` lalu muat sebagai komponen atau `<img>`.

```tsx
// Contoh: QR panel
import qrScan from '@/assets/animations/qr-scan.svg?react';

export function QrPanel() {
  return <qrScan className="h-64 w-64" aria-label="Memindai QR" role="img" />;
}
```

Catatan:
- Gunakan `?react` (vite-plugin-svgr) agar SVG bisa diberi class Tailwind.
- Animasi SMIL (`<animate>`) bisa dihentikan dengan `prefers-reduced-motion` lewat CSS.

```css
@media (prefers-reduced-motion: reduce) {
  svg * {
    animation: none !important;
  }
}
```

## Daftar animasi tersedia

| File | Dipakai di | Keterangan |
|---|---|---|
| `logo-pulse.svg` | Splash, halaman login | Logo dengan denyut halus |
| `qr-scan.svg` | QrPanel | Garis pemindai bergerak di atas QR |
| `connected-check.svg` | Status AUTHENTICATED/READY | Lingkaran dan centang tergambar |
| `message-send.svg` | Kartu API / tombol kirim uji | Gelembung pesan terbang ke tujuan |

## Aturan

- Jangan mengubah warna di SVG tanpa menyamakannya dengan token.
- Setiap SVG harus punya `viewBox` dan `aria-label` atau `<title>`.
- Ukuran file SVG di bawah 10 KB.
