#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000}"
COOKIE_JAR="$(mktemp)"
trap 'rm -f "$COOKIE_JAR"' EXIT

login=$(curl -fsS -c "$COOKIE_JAR" -H 'Content-Type: application/json' -d "{\"username\":\"${ADMIN_USERNAME:-admin}\",\"password\":\"${ADMIN_PASSWORD:?set ADMIN_PASSWORD}\"}" "$BASE_URL/api/auth/login")
echo "$login" | grep -q '"success":true'
username="smoke_$(date +%s)_$$"
curl -fsS -b "$COOKIE_JAR" -H 'Content-Type: application/json' -d "{\"username\":\"$username\",\"name\":\"Pengguna Smoke\",\"password\":\"SmokePass-12345\"}" "$BASE_URL/api/admin/users" >/dev/null
curl -fsS -b "$COOKIE_JAR" -H 'Content-Type: application/json' -d "{\"username\":\"$username\",\"password\":\"SmokePass-12345\"}" "$BASE_URL/api/auth/login" >/dev/null
curl -fsS -b "$COOKIE_JAR" -H 'Content-Type: application/json' -d '{"label":"Smoke instance"}' "$BASE_URL/api/instances" >/dev/null
sleep 1
key_result=$(curl -fsS -b "$COOKIE_JAR" -H 'Content-Type: application/json' -d '{"name":"smoke test","mode":"test"}' "$BASE_URL/api/keys")
api_key=$(printf '%s' "$key_result" | sed -E 's/.*"key":"([^"]+)".*/\1/')
curl -fsS -H "X-API-Key: $api_key" -H 'Content-Type: application/json' -d '{"phone":"081234567890","message":"Tes smoke test"}' "$BASE_URL/api/v1/messages/send" | grep -q '"status":"queued"'
echo 'Smoke test berhasil.'
