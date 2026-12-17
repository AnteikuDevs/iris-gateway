# Dokumentasi API

Base URL: `https://domain-anda.com/api`.

Dashboard menggunakan cookie sesi `httpOnly`. Semua fitur operasional tersedia bagi admin dan user dalam workspace masing-masing; admin juga memiliki endpoint pengelolaan user. API eksternal memakai `X-API-Key` yang dibatasi ke workspace dan satu device pemilik key.

## Autentikasi dashboard

| Method | Path           | Akses  | Fungsi                      |
| ------ | -------------- | ------ | --------------------------- |
| POST   | `/auth/login`  | Publik | Login admin/user            |
| POST   | `/auth/logout` | Login  | Mengakhiri sesi             |
| GET    | `/auth/me`     | Login  | Role dan workspace saat ini |

## Operasional workspace (admin dan user)

| Method                | Path                         | Fungsi                                                               |
| --------------------- | ---------------------------- | -------------------------------------------------------------------- |
| GET/POST              | `/instances`                 | Daftar/tambah device (maksimal 2 per workspace)                      |
| POST                  | `/instances/:id/connect`     | Mulai/restart sesi device milik workspace dan meminta QR             |
| POST                  | `/instances/:id/disconnect`  | Memutuskan sesi tanpa menghapus konfigurasi                          |
| PATCH                 | `/instances/:id`             | Mengubah nama device                                                 |
| DELETE                | `/instances/:id`             | Menghapus device dan API key yang terikat                            |
| POST                  | `/admin/users/:id/instances` | Admin membuat device dalam workspace user terpilih                   |
| GET/POST              | `/keys`                      | Daftar token dan rotasi token aktif untuk satu device                |
| DELETE                | `/keys/:id`                  | Cabut key                                                            |
| POST                  | `/messages/send`             | Kirim pesan dari dashboard                                           |
| GET                   | `/messages/logs`             | Log 50 pengiriman terbaru pada workspace saat ini (tanpa isi pesan)   |
| GET/POST/PATCH/DELETE | `/templates[/:id]`           | CRUD template pesan                                                  |
| GET/POST/PATCH/DELETE | `/polls[/:id]`               | CRUD polling yang dapat digunakan ulang di aturan auto-reply          |
| GET/POST/PATCH/DELETE | `/submission-forms[/:id]`    | CRUD form pertanyaan untuk mengumpulkan jawaban responder             |
| GET                   | `/submission-records`        | 100 data submission terbaru dalam workspace saat ini                 |
| GET                   | `/submission-records/export` | Ekspor seluruh rekaman submission workspace sebagai CSV untuk Excel   |
| GET/PUT               | `/auto-reply/settings`       | Baca/ubah status aktif dan balasan default opsional                  |
| GET/POST/PATCH/DELETE | `/auto-reply/rules[/:id]`    | CRUD aturan dengan mode pencocokan, prioritas dan cakupan device     |
| GET/POST/PATCH/DELETE | `/faqs[/:id]`                | CRUD alur responder bertingkat                             |

Semua operasi di atas mengambil `workspaceId` dari principal sesi, bukan dari parameter request. Pembuatan device hanya membuat record berstatus `CREATED`; gunakan `POST /instances/:id/connect` untuk memulai sesi dan meminta QR. Status `READY` hanya boleh datang dari event WhatsApp `ready` setelah autentikasi (atau pemulihan sesi tersimpan). Driver mock menampilkan QR simulasi yang tidak dapat dipindai dan tetap di `QR_PENDING`. Payload kirim pesan: `{ "phone": "08...", "message": "...", "instance_id": "..." }`; `instance_id` dapat dihilangkan untuk memilih device READY pertama. Nomor `08...` dan `+62...` dinormalisasi ke `62...`.

`GET /messages/logs` memfilter dengan workspace dari cookie sesi dan hanya mengembalikan tujuan, status, kode error, waktu, dan label device. Isi pesan tidak disimpan atau dikembalikan.

## Admin

| Method | Path               | Fungsi                                  |
| ------ | ------------------ | --------------------------------------- |
| GET    | `/admin/users`     | Daftar user                             |
| POST   | `/admin/users`     | Buat user beserta workspace operasional |
| PATCH  | `/admin/users/:id` | Aktifkan/nonaktifkan user               |

Device yang dibuat admin atas nama user dimiliki workspace user tersebut, tunduk kuota 2 device, dan QR/status realtime hanya dikirim ke room workspace pemilik.

## API key eksternal

Key dikirim pada header `X-API-Key`. Key baru berformat `iris-{32 karakter acak heksadesimal}-wiga`. Database menyimpan hash SHA-256 untuk autentikasi, prefix identifikasi, dan ciphertext AES-256-GCM untuk memungkinkan pemilik workspace menyalin ulang token aktif kapan saja. Plaintext hanya tersedia melalui `POST /api/keys/:id/reveal` setelah autentikasi dan pemeriksaan workspace. Setiap device memiliki maksimal satu key aktif. Saat `POST /api/keys` dipanggil dengan `instance_id`, key aktif sebelumnya untuk device itu dicabut dalam transaksi yang sama, lalu key pengganti dibuat.

`GET /api/v1/templates` mengembalikan template workspace yang dapat dipakai oleh key tersebut.

Key harus dibuat lewat dashboard dengan memilih device di workspace aktif. Setiap key hanya dapat mengirim melalui satu device. Key lama yang belum memiliki ikatan device ditolak dengan `API_KEY_DEVICE_REQUIRED` dan harus dibuat ulang.

Untuk menyalin token aktif yang sudah pernah dibuat, dashboard memanggil `POST /api/keys/:id/reveal`; respons berisi `{ "token": "iris-…-wiga" }`. Endpoint hanya mengembalikan key aktif milik workspace sesi. Key lama tetap valid sampai dicabut atau dirotasi; token pengganti menggunakan format `iris-{key}-wiga`.

### `POST /v1/messages/send`

```json
{
  "phone": "081234567890",
  "message": "Halo, pesanan Anda sudah kami terima."
}
```

Balasan mengandung `message_id`, `instance_id`, nomor tujuan ternormalisasi, status antrean, dan waktu pembuatan. Device pengirim otomatis ditentukan dari API key. `instance_id` opsional boleh disertakan hanya jika sama dengan device yang terikat pada key; device lain ditolak dengan `INSTANCE_KEY_MISMATCH`. `GET /v1/messages/:message_id` hanya dapat memeriksa log dari device key tersebut; `GET /v1/instances` hanya mengembalikan device terikat. Status pesan: `queued`, `sending`, `sent`, `failed`.

## Auto-reply dan FAQ

Aturan aktif dicocokkan case-insensitive dengan mode `exact`, `contains` (default), `begins_with`, atau `ends_with`, lalu dipilih menurut prioritas tertinggi. Payload rule menerima `matchMode` dan `responseType` (`text`, `poll`, atau `submission`); untuk jenis `poll`, sertakan `pollId`; untuk `submission`, sertakan `submissionId` dari form workspace. Kata kunci `*` tetap cocok untuk semua pesan. Polling berisi 2–12 pilihan dan dapat mengizinkan satu atau beberapa jawaban. Submission mengirim pertanyaan satu per satu, menyimpan jawaban tiap pesan, dan selesai setelah seluruh pertanyaan dijawab. Sesi aktif kedaluwarsa setelah 15 menit tanpa jawaban. `GET /submission-records` mengembalikan status dan jawaban terbaru milik workspace; `GET /submission-records/export` mengekspor semua rekaman sebagai CSV UTF-8 yang bisa dibuka di Excel. Rule dapat dibatasi ke satu device atau berlaku untuk semua device workspace. Pengaturan menerima `fallbackEnabled` dan `fallbackMessage`; balasan default hanya dikirim jika keduanya aktif/terisi dan tidak ada rule atau FAQ yang cocok. Alur responder disusun sebagai pohon dengan kedalaman bebas; pesan trigger membuka menu bernomor, pilihan angka mengirim jawaban atau submenu. Konteks pilihan disimpan in-memory selama 15 menit per workspace/device/pengirim. Semua balasan melewati antrean dan batas harian biasa.

Penerimaan pesan masuk membutuhkan `WA_DRIVER=real`; driver mock tidak menerima pesan WhatsApp sungguhan. Status/QR Socket.IO dikirim sebagai `instance:status` dan `instance:qr` ke room privat `workspace:<workspaceId>`.

## Template pada API pengiriman

Pembuatan device otomatis menerbitkan API key yang terikat pada device. Nilai asli key hanya dikembalikan sekali dalam response pembuatan device; salin saat ditampilkan.

Endpoint `POST /api/v1/messages/send` menerima salah satu dari `message` atau `template_id`. Untuk template, parameter `{{name}}` di isi template diisi lewat object `parameters`:

```json
{
  "phone": "081234567890",
  "template_id": "clx_template_id",
  "parameters": {
    "name": "Nia",
    "description": "Pesanan #INV-001 sudah dikirim"
  }
}
```

Tepat salah satu dari `message` atau `template_id` harus diisi. Semua placeholder harus memiliki parameter string. `TEMPLATE_PARAMETERS_MISSING` dikembalikan jika ada parameter yang kurang, sedangkan template di luar workspace menghasilkan `TEMPLATE_NOT_FOUND`. Daftar template untuk API key tersedia lewat `GET /api/v1/templates` dengan header `X-API-Key` yang sama.

## Alur responder bertingkat

Endpoint data tetap `/faqs` untuk kompatibilitas, tetapi tampil di dashboard sebagai **Alur percakapan**. Node dapat memiliki submenu pada kedalaman berapa pun. Pesan pemicu menampilkan pilihan bernomor; tiap pilihan bisa membuka submenu berikutnya hingga node dengan jawaban. Konteks pilihan tetap berlaku 15 menit dan dibatasi per workspace, device, serta pengirim.
