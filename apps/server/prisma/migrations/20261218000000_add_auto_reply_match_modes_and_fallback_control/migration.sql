ALTER TABLE "auto_reply_settings"
ADD COLUMN "fallback_enabled" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "auto_reply_rules"
ADD COLUMN "match_mode" TEXT NOT NULL DEFAULT 'contains';
