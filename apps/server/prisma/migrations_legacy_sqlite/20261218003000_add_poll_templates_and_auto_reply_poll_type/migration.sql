CREATE TABLE "poll_templates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspace_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "allow_multiple_answers" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "poll_templates_workspace_id_fkey"
      FOREIGN KEY ("workspace_id") REFERENCES "workspaces" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "poll_templates_workspace_id_name_key" ON "poll_templates"("workspace_id", "name");
CREATE INDEX "poll_templates_workspace_id_idx" ON "poll_templates"("workspace_id");

CREATE TABLE "poll_template_options" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "poll_template_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "poll_template_options_poll_template_id_fkey"
      FOREIGN KEY ("poll_template_id") REFERENCES "poll_templates" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "poll_template_options_poll_template_id_position_key" ON "poll_template_options"("poll_template_id", "position");

ALTER TABLE "auto_reply_rules" ADD COLUMN "response_type" TEXT NOT NULL DEFAULT 'text';
ALTER TABLE "auto_reply_rules" ADD COLUMN "poll_id" TEXT REFERENCES "poll_templates" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
