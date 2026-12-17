# Backend Agent

## Lingkup

- Express/Fastify server, routing, dan middleware
- Session manager untuk instance wwebjs, pengiriman polling, dan submission bertahap
- Database (users, api_keys, instances, message_logs)
- Autentikasi admin dan user, serta validasi API key
- Socket.IO untuk mengirim QR dan status ke dashboard
- Workspace operasional yang tersedia untuk admin dan user: device, pengiriman pesan, template, auto-reply, dan FAQ/pertanyaan bertingkat

## Cakupan akun dan kepemilikan

- Admin dan user sama-sama dapat menggunakan fitur workspace umum. Admin tetap memiliki hak tambahan untuk mengelola akun user; jangan mencampur hak tersebut dengan kepemilikan data operasional.
- Semua device, template, aturan auto-reply, FAQ/sub-pertanyaan, log, dan API key harus memiliki owner/workspace yang eksplisit. Setiap API key juga terikat pada satu device; setiap read, write, update, delete, job, dan pemilihan device wajib membatasi owner serta device yang diizinkan.
- Sebelum membuat aset milik admin, audit schema saat ini (`Instance.userId`) dan tetapkan model pemilik kanonis lintas-role beserta migrasi yang kompatibel. Jangan memakai `admin.id` sebagai `userId`, jangan mengaitkan aset admin ke akun user arbitrer, dan jangan mengandalkan filter UI.
- API key hanya mengizinkan operasi dalam workspace dan device yang terikat pada key. Hak admin di dashboard tidak boleh melewati isolasi data antar-workspace atau antar-device.

## Yang harus dijaga

### Session manager

- Instance baru harus tetap `CREATED` sampai pemilik workspace menekan Hubungkan (`POST /api/instances/:id/connect`); endpoint create tidak otomatis membuka sesi.
- Status `READY` hanya berasal dari event `ready` driver WhatsApp yang sudah terautentikasi. Driver mock boleh menampilkan QR placeholder untuk alur UI, tetapi tidak boleh mengklaim device sudah terhubung.

- Setiap instance punya `clientId` unik dan folder `dataPath` sendiri.
- Siklus status: `INITIALIZING → QR_PENDING → AUTHENTICATED → READY → DISCONNECTED`.
- Gunakan `LocalAuth` dengan `dataPath` yang berada di volume persisten.
- Tangani event `qr`, `ready`, `authenticated`, `auth_failure`, `disconnected`.
- Reconnect otomatis dengan backoff. Jangan membuat loop tanpa jeda.
- Saat `destroy` atau hapus instance, panggil `client.destroy()` lalu bersihkan folder session.
- Batasi jumlah instance aktif di level server untuk menjaga RAM.

### Endpoint pengiriman pesan

- Autentikasi lewat header `X-API-Key`. Bandingkan hash dengan `timingSafeEqual`.
- Validasi body dengan schema (misalnya Zod atau Joi).
- Normalisasi nomor sebelum `isRegisteredUser`.
- API eksternal wajib memakai instance yang terikat pada API key; `instance_id` lain harus ditolak. Dashboard boleh memilih device `READY` milik workspace.
- Catat setiap percobaan ke `message_logs`, termasuk yang gagal.
- Kembalikan kode HTTP yang konsisten (lihat `docs/API.md`).

### Antrean pengiriman

- Gunakan antrean per instance (misalnya BullMQ atau antrean in-memory sederhana untuk tahap awal).
- Terapkan jeda acak 1 sampai 3 detik antar pesan dari instance yang sama.
- Batasi pengiriman harian per instance dan simpan hitungannya.

### Template pesan dan auto-reply

- Simpan template dan pengaturan auto-reply per workspace; validasi panjang konten dan placeholder sebelum disimpan/dikirim.
- Auto-reply harus dapat membalas teks, polling, atau memulai submission. Rekaman submission berisi jawaban responder dan wajib memiliki query workspace scope seperti aset operasional lain.
- Auto-reply harus dapat diaktifkan/nonaktifkan per workspace dan per device jika desain produk membutuhkannya. Jangan menjalankan rule untuk device yang bukan milik workspace.
- Representasikan FAQ sebagai pertanyaan dan sub-pertanyaan yang terstruktur, bukan hanya string bebas; dokumentasikan strategi pencocokan, fallback, urutan prioritas, dan pencegahan loop sebelum mengimplementasikan listener pesan masuk.
- Pengiriman dari template dan auto-reply tetap melewati antrean per device, jeda pengiriman, batas harian, logging aman, dan verifikasi recipient yang sesuai.
- Jangan menyimpan isi pesan sensitif atau payload WhatsApp ke log tanpa dasar dokumentasi keamanan.

## Pola kode

```js
// Contoh pemanggilan yang diharapkan di service layer
async function sendMessage({ userId, apiKeyId, phone, message, instanceId }) {
  const instance = await instanceService.pickReadyInstance(userId, instanceId);
  if (!instance) throw new AppError(503, 'SESSION_NOT_READY');

  const number = normalizePhone(phone); // 081... -> 6281...
  const jid = await instance.client.getNumberId(number);
  if (!jid) throw new AppError(404, 'NUMBER_NOT_REGISTERED');

  await queue.enqueue(instance.id, () => instance.client.sendMessage(jid._serialized, message));
}
```

## Jangan lakukan

- Jangan menyimpan API key dalam bentuk plaintext.
- Jangan membagikan folder session antar instance.
- Jangan menjalankan `sendMessage` secara paralel untuk satu instance tanpa antrean.
- Jangan mengembalikan stack trace ke client. Log di server saja.
