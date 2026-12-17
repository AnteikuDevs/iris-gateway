PRAGMA foreign_keys=OFF;

CREATE TABLE "workspaces" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "admin_id" TEXT,
  "user_id" TEXT,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "workspaces_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "workspaces_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "workspaces_admin_id_key" ON "workspaces"("admin_id");
CREATE UNIQUE INDEX "workspaces_user_id_key" ON "workspaces"("user_id");

INSERT INTO "workspaces" ("id", "admin_id") SELECT 'ws_admin_' || "id", "id" FROM "admins";
INSERT INTO "workspaces" ("id", "user_id") SELECT 'ws_user_' || "id", "id" FROM "users";

ALTER TABLE "api_keys" RENAME TO "api_keys_old";
ALTER TABLE "instances" RENAME TO "instances_old";
ALTER TABLE "message_logs" RENAME TO "message_logs_old";

CREATE TABLE "api_keys" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workspace_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "prefix" TEXT NOT NULL,
  "hash" TEXT NOT NULL,
  "revoked_at" DATETIME,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "api_keys_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "instances" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workspace_id" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "phone" TEXT,
  "status" TEXT NOT NULL DEFAULT 'CREATED',
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "instances_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO "api_keys" ("id", "workspace_id", "name", "prefix", "hash", "revoked_at", "created_at")
SELECT a."id", w."id", a."name", a."prefix", a."hash", a."revoked_at", a."created_at"
FROM "api_keys_old" a JOIN "workspaces" w ON w."user_id" = a."user_id";

INSERT INTO "instances" ("id", "workspace_id", "label", "phone", "status", "created_at")
SELECT i."id", w."id", i."label", i."phone", i."status", i."created_at"
FROM "instances_old" i JOIN "workspaces" w ON w."user_id" = i."user_id";

CREATE TABLE "message_logs" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workspace_id" TEXT NOT NULL,
  "instance_id" TEXT,
  "api_key_id" TEXT,
  "to" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'queued',
  "error_code" TEXT,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" DATETIME NOT NULL,
  CONSTRAINT "message_logs_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "message_logs_instance_id_fkey" FOREIGN KEY ("instance_id") REFERENCES "instances" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "message_logs_api_key_id_fkey" FOREIGN KEY ("api_key_id") REFERENCES "api_keys" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

INSERT INTO "message_logs" ("id", "workspace_id", "instance_id", "api_key_id", "to", "status", "error_code", "created_at", "updated_at")
SELECT m."id", w."id", i."id", k."id", m."to", m."status", m."error_code", m."created_at", m."updated_at"
FROM "message_logs_old" m
JOIN "workspaces" w ON w."user_id" = m."user_id"
LEFT JOIN "instances" i ON i."id" = m."instance_id" AND i."workspace_id" = w."id"
LEFT JOIN "api_keys" k ON k."id" = m."api_key_id" AND k."workspace_id" = w."id";

DROP TABLE "message_logs_old";
DROP TABLE "instances_old";
DROP TABLE "api_keys_old";

CREATE UNIQUE INDEX "api_keys_hash_key" ON "api_keys"("hash");
CREATE INDEX "api_keys_workspace_id_idx" ON "api_keys"("workspace_id");
CREATE INDEX "instances_workspace_id_idx" ON "instances"("workspace_id");
CREATE INDEX "message_logs_workspace_id_idx" ON "message_logs"("workspace_id");

CREATE TABLE "message_templates" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workspace_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" DATETIME NOT NULL,
  CONSTRAINT "message_templates_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "message_templates_workspace_id_name_key" ON "message_templates"("workspace_id", "name");
CREATE INDEX "message_templates_workspace_id_idx" ON "message_templates"("workspace_id");

CREATE TABLE "auto_reply_settings" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workspace_id" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "fallback_message" TEXT,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" DATETIME NOT NULL,
  CONSTRAINT "auto_reply_settings_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "auto_reply_settings_workspace_id_key" ON "auto_reply_settings"("workspace_id");
INSERT INTO "auto_reply_settings" ("id", "workspace_id", "enabled", "created_at", "updated_at")
SELECT 'ar_' || "id", "id", false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM "workspaces";

CREATE TABLE "auto_reply_rules" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workspace_id" TEXT NOT NULL,
  "instance_id" TEXT,
  "keyword" TEXT NOT NULL,
  "response" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "priority" INTEGER NOT NULL DEFAULT 0,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" DATETIME NOT NULL,
  CONSTRAINT "auto_reply_rules_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "auto_reply_rules_instance_id_fkey" FOREIGN KEY ("instance_id") REFERENCES "instances" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "auto_reply_rules_workspace_id_enabled_priority_idx" ON "auto_reply_rules"("workspace_id", "enabled", "priority");

CREATE TABLE "faq_questions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workspace_id" TEXT NOT NULL,
  "parent_id" TEXT,
  "question" TEXT NOT NULL,
  "answer" TEXT,
  "keyword" TEXT,
  "position" INTEGER NOT NULL DEFAULT 0,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" DATETIME NOT NULL,
  CONSTRAINT "faq_questions_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "faq_questions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "faq_questions" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "faq_questions_workspace_id_parent_id_position_idx" ON "faq_questions"("workspace_id", "parent_id", "position");

PRAGMA foreign_keys=ON;
