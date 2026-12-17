# Arsitektur IRIS WIGA

## Gambaran besar

```
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”   HTTPS    â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”     â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚  Dashboard â”‚ â”€â”€â”€â”€â”€â”€â”€â”€â”€â–¶ â”‚  Express API   â”‚ â”€â”€â–¶ â”‚ Session Manager      â”‚
â”‚  (React)   â”‚ â—€â”€â”€â”€â”€â”€â”€â”€â”€â”€ â”‚  + Socket.IO   â”‚     â”‚  â”œâ”€ instance #1 (wwebjs)
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜  realtime  â””â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”˜     â”‚  â”œâ”€ instance #2 (wwebjs)
                                  â”‚              â”‚  â””â”€ ...              â”‚
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”   API key          â”‚              â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
â”‚ Sistem     â”‚ â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜                         â”‚
â”‚ eksternal  â”‚                                   â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â–¼â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜                                   â”‚ Volume session       â”‚
                                                 â”‚ (LocalAuth per inst.)â”‚
                  â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”               â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                  â”‚ PostgreSQL / â”‚
                  â”‚ SQLite       â”‚ â—€â”€â”€ users, api_keys, instances, logs
                  â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
```

## Cakupan workspace

Admin dan user sama-sama memiliki workspace operasional untuk mengelola device/instance WhatsApp, mengirim pesan, membuat template, mengatur auto-reply, menyusun FAQ berupa pertanyaan dan sub-pertanyaan, serta mengelola API key. Admin memiliki tambahan hak untuk membuat dan mengelola akun user; hak tersebut tidak menjadikan admin pemilik data workspace milik user.

Setiap aset operasional terikat pada `Workspace` kanonis. Workspace berelasi opsional satu-ke-satu dengan Admin atau User. `Instance`, `ApiKey`, `MessageLog`, template, rule auto-reply, pengaturan, dan FAQ memiliki `workspaceId`; query dashboard dan API key wajib mengunci scope tersebut. Setiap API key juga terikat ke satu `Instance`; API key tidak dapat memilih nomor lain. Migrasi membuat workspace admin/user yang telah ada dan memindahkan data lama tanpa mengaitkan aset admin ke user arbitrer. Batas dua instance diterapkan per workspace.

Template, polling, submission, auto-reply, dan FAQ tersedia bagi kedua role. Aturan auto-reply dicocokkan case-insensitive menggunakan mode exact/contains/begins_with/ends_with menurut prioritas dan dapat membalas teks, mengirim polling tersimpan, atau memulai submission bertahap. Submission menyimpan snapshot pertanyaan dan jawaban dengan status/durasi sesi, lalu mengekspos data hanya pada workspace pemilik. Polling workspace memiliki pertanyaan, 2–12 pilihan, dan pengaturan multi-jawaban. Alur responder berupa pohon bertingkat, menu bernomor, serta balasan default opsional. Konteks FAQ dan sesi submission kedaluwarsa setelah 15 menit tanpa interaksi. Listener hanya menerima pesan masuk dengan driver real. Balasan tetap menggunakan antrean dan batas pengiriman workspace; pesan dari diri sendiri diabaikan untuk mencegah loop.

## Komponen

### 1. Web (React)

Dashboard admin dan user. Berkomunikasi dengan API lewat cookie `httpOnly` dan dengan server lewat Socket.IO untuk QR dan status.

### 2. API Server (Express)

Menangani autentikasi, CRUD user dan aset workspace, template, auto-reply, FAQ, serta pengiriman pesan dashboard dan API eksternal (`/api/v1/*`).

### 3. Session Manager

Mengelola siklus hidup setiap instance wwebjs: membuat, inisialisasi, menerima QR, reconnect, dan menghapus. Menyimpan referensi client di memori dalam `Map<instanceId, Client>`.

### 4. Antrean pengiriman

Satu antrean per instance agar pengiriman berurutan dan ada jeda antar pesan.

### 5. Database

Prisma menyimpan admin/user, workspace, sesi, hash API key, instance, log pengiriman, template, pengaturan/rule auto-reply, dan FAQ.

### 6. Volume session

Folder `.wwebjs_auth` per instance. Harus persisten agar user tidak perlu scan ulang setelah restart.

## Alur data

### Login admin

1. Admin kirim `POST /api/auth/login`.
2. Server verifikasi password (argon2/bcrypt) dan membuat cookie sesi.

### Membuat user

1. Admin kirim `POST /api/admin/users`.
2. Server membuat user dengan status aktif.

### Menghubungkan nomor

1. Admin atau user membuat device lewat `POST /api/instances` (maksimal 2 per workspace); status awal `CREATED` dan sesi belum berjalan. Admin dapat membuat device atas nama user, dengan user sebagai pemilik workspace.
2. Pemilik menekan tombol Hubungkan (`POST /api/instances/:id/connect`); Session Manager membuat client dan memanggil `initialize()`.
3. Event QR/status dikirim ke room privat `workspace:<workspaceId>` agar QR tampil di dashboard pemilik.
4. Pengguna memindai QR. Hanya event `ready` dari driver WhatsApp yang mengubah status menjadi `READY`. QR mock tidak dapat dipindai dan tidak menandai device sebagai siap.

### Mengirim pesan dari sistem eksternal

1. Sistem kirim `POST /api/v1/messages/send` dengan header `X-API-Key`.
2. Server cek hash key, mengambil hanya instance yang terikat dan berstatus `READY`, lalu normalisasi nomor.
3. Pesan masuk antrean instance. Hasil dicatat di `message_logs`.

## Keputusan desain

| Keputusan                | Alasan                                                     |
| ------------------------ | ---------------------------------------------------------- |
| wwebjs dengan LocalAuth  | Sederhana untuk skala awal, tanpa biaya API                |
| Satu client per instance | Isolasi sesi, crash satu nomor tidak memengaruhi yang lain |
| Antrean per instance     | Menjaga jeda dan mengurangi risiko banned                  |
| API key di header        | Body tetap bersih, mudah diganti tanpa mengubah payload    |
| Socket.IO untuk status   | QR dan status perlu realtime tanpa polling                 |

## Skala dan batasan

- Setiap instance aktif memakai sekitar 150 sampai 400 MB RAM karena Chromium.
- Target awal: satu server dengan 4 vCPU dan 8 GB RAM untuk sekitar 20 sampai 30 instance.
- Jika melebihi itu, pertimbangkan pembagian instance ke beberapa node dengan load balancing berdasarkan `workspaceId`.

## Auto-reply

1. Driver real menyampaikan pesan masuk ke handler server; pesan sendiri tidak diproses.
2. Handler mencari pilihan FAQ aktif, rule keyword berdasar prioritas, atau FAQ trigger dalam workspace/device yang sama.
3. Jawaban/menu/fallback dimasukkan ke antrean instance dengan batas pengiriman reguler.

Status dan QR Socket.IO menggunakan event instance:status dan instance:qr pada room workspace:<workspaceId>. Queue dan konteks menu FAQ saat ini in-memory per process; untuk multi-node kelak gunakan koordinasi eksternal dan routing berdasarkan workspaceId.
