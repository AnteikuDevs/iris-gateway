# Deployment

Panduan ini memakai **Docker Compose** di satu VPS dengan Nginx sebagai reverse proxy.

## Kebutuhan server

- Ubuntu 22.04 atau 24.04
- Minimal 4 vCPU, 8 GB RAM (untuk sekitar 20 sampai 30 instance)
- Disk 40 GB SSD
- Domain dengan DNS mengarah ke IP server

## Struktur folder di server

```
/opt/wa-gateway/
├── docker-compose.yml
├── .env
├── data/
│   ├── db/            # volume database
│   └── sessions/      # volume session wwebjs (JANGAN DIHAPUS)
└── nginx/
    └── default.conf
```

## docker-compose.yml (contoh)

```yaml
services:
  server:
    build: ./apps/server
    restart: unless-stopped
    env_file: .env
    environment:
      PUPPETEER_EXECUTABLE_PATH: /usr/bin/chromium
      WA_SESSION_DIR: /data/sessions
    volumes:
      - ./data/sessions:/data/sessions
    shm_size: "1gb"
    deploy:
      resources:
        limits:
          memory: 6g

  web:
    build: ./apps/web
    restart: unless-stopped

  db:
    image: postgres:16-alpine
    restart: unless-stopped
    env_file: .env
    volumes:
      - postgres_data:/var/lib/postgresql/data

  nginx:
    image: nginx:1.27-alpine
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/default.conf:/etc/nginx/conf.d/default.conf:ro
      - /etc/letsencrypt:/etc/letsencrypt:ro
    depends_on: [server, web]
```

## Dockerfile server (ringkas)

```dockerfile
FROM node:20-bookworm-slim

RUN apt-get update && apt-get install -y chromium fonts-liberation \
    && rm -rf /var/lib/apt/lists/*

ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .

USER node
CMD ["node", "dist/index.js"]
```

Catatan: jalankan sebagai `node` (bukan root) agar Chromium lebih aman.

## Nginx (contoh)

```nginx
server {
    listen 80;
    server_name domain-anda.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name domain-anda.com;

    ssl_certificate     /etc/letsencrypt/live/domain-anda.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/domain-anda.com/privkey.pem;

    location /api/ {
        proxy_pass http://server:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /socket.io/ {
        proxy_pass http://server:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }

    location / {
        proxy_pass http://web:80;
    }
}
```

## Langkah deploy

```bash
# 1. Siapkan folder dan env
cd /opt/wa-gateway
cp .env.example .env   # isi nilai yang benar

# 2. Build dan jalankan
docker compose build
docker compose up -d

# 3. Cek log
docker compose logs -f server

# 4. Buat admin pertama
docker compose exec server node scripts/create-admin.js
```

## Backup

Backup **harus** mencakup:
- PostgreSQL (gunakan `pg_dump`, bukan menyalin volume saat database aktif)
- `data/sessions/` (tanpa ini semua user harus scan ulang)

Contoh cron harian:

```bash
0 2 * * * docker compose exec -T db pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" | gzip > "/backup/wa-gateway-db-$(date +\%F).sql.gz"
```

Enkripsi backup sebelum dipindahkan ke penyimpanan lain.

## Update aplikasi

```bash
git pull
docker compose build server web
docker compose up -d server web
```

Sesi WhatsApp tetap aman selama volume `data/sessions` tidak dihapus.

## Pemantauan

- Pantau penggunaan RAM dengan `docker stats`.
- Set alert jika memori server di atas 85%.
- Pantau log untuk `auth_failure` dan `disconnected` yang sering berulang.

## Rollback

1. `git checkout <tag-sebelumnya>`
2. `docker compose up -d --build server web`
3. Jika migrasi database sudah jalan, jalankan rollback migrasi sebelum start ulang.
