# Skill: Siklus Sesi wwebjs

Gunakan skill ini ketika membuat, menghubungkan, memutus, atau menghapus instance WhatsApp.

## Kepemilikan dan isolasi

- Setiap instance dimiliki satu workspace kanonis, bukan sekadar role admin/user.
- `clientId`, folder auth, status, QR room, pemulihan startup, pengiriman, dan cleanup harus diturunkan dari instance milik workspace terautentikasi.
- Admin dan user dapat memiliki instance pada workspace masing-masing. Aksi admin atas device user harus secara eksplisit memilih user sebagai owner; jangan menganggap itu sebagai device workspace admin.
- Terapkan kuota maksimal dua instance per workspace pada service layer.

## Status instance

| Status | Arti | Tindakan UI |
|---|---|---|
| `CREATED` | Instance dibuat, belum dijalankan | Tombol "Hubungkan" |
| `INITIALIZING` | Chromium sedang dijalankan | Animasi loading |
| `QR_PENDING` | Menunggu scan | Tampilkan QR + animasi scan |
| `AUTHENTICATED` | QR berhasil dipindai | Animasi sukses singkat |
| `READY` | Siap mengirim pesan | Badge hijau/orange |
| `DISCONNECTED` | Putus, bisa reconnect | Tombol "Hubungkan ulang" |
| `ERROR` | Gagal (auth_failure, crash) | Pesan error + tombol reset |

Device yang baru dibuat tetap `CREATED`; jangan otomatis membuat client pada endpoint create. Pemilik workspace menekan Hubungkan untuk memulai sesi dan meminta QR. Status `READY` hanya dipancarkan setelah event `ready` dari WhatsApp nyata. QR dari driver mock adalah placeholder, tidak bisa dipindai, dan tidak boleh membuat status terhubung.

## Contoh inisialisasi

```js
import { Client, LocalAuth } from 'whatsapp-web.js';

function createClient(instanceId) {
  return new Client({
    authStrategy: new LocalAuth({
      clientId: instanceId,
      dataPath: process.env.WA_SESSION_DIR, // volume persisten
    }),
    puppeteer: {
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    },
  });
}

client.on('qr', (qr) => emit(instanceId, 'qr', qr));
client.on('authenticated', () => setStatus(instanceId, 'AUTHENTICATED'));
client.on('ready', () => setStatus(instanceId, 'READY'));
client.on('auth_failure', () => setStatus(instanceId, 'ERROR'));
client.on('disconnected', (reason) => scheduleReconnect(instanceId, reason));

await client.initialize();
```

## Aturan reconnect

- Backoff eksponensial: 5 detik, 10 detik, 20 detik, maksimal 5 menit.
- Setelah 5 kali gagal berturut-turut, status menjadi `ERROR` dan reconnect otomatis dihentikan.
- Jika `reason === 'LOGOUT'`, hapus session dan minta user scan ulang. Jangan reconnect.

## Menghapus instance

1. Hentikan antrean pengiriman untuk instance tersebut.
2. Panggil `client.destroy()`.
3. Hapus folder `dataPath/session-<instanceId>`.
4. Hapus record di database (atau tandai `deleted_at`).

## Kesalahan umum

- **Chromium tidak ditemukan di Docker**: pastikan `PUPPETEER_EXECUTABLE_PATH` diset di image.
- **Memory habis**: periksa jumlah instance aktif dan jalankan GC di antara operasi besar.
- **QR tidak muncul**: pastikan event `qr` dikirim ke room socket milik user yang benar.
