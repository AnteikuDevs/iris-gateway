CREATE TABLE "submission_forms" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspace_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "completion_message" TEXT NOT NULL DEFAULT 'Terima kasih! Data Anda sudah kami terima.',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "submission_forms_workspace_id_fkey"
      FOREIGN KEY ("workspace_id") REFERENCES "workspaces" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "submission_forms_workspace_id_name_key" ON "submission_forms"("workspace_id", "name");
CREATE INDEX "submission_forms_workspace_id_idx" ON "submission_forms"("workspace_id");

CREATE TABLE "submission_questions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "form_id" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "submission_questions_form_id_fkey"
      FOREIGN KEY ("form_id") REFERENCES "submission_forms" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "submission_questions_form_id_position_key" ON "submission_questions"("form_id", "position");

CREATE TABLE "submission_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspace_id" TEXT NOT NULL,
    "instance_id" TEXT,
    "form_id" TEXT NOT NULL,
    "form_name" TEXT NOT NULL,
    "sender_phone" TEXT NOT NULL,
    "questions_snapshot" TEXT NOT NULL,
    "completion_message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "current_index" INTEGER NOT NULL DEFAULT 0,
    "expires_at" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" DATETIME,
    CONSTRAINT "submission_entries_workspace_id_fkey"
      FOREIGN KEY ("workspace_id") REFERENCES "workspaces" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "submission_entries_instance_id_fkey"
      FOREIGN KEY ("instance_id") REFERENCES "instances" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "submission_entries_form_id_fkey"
      FOREIGN KEY ("form_id") REFERENCES "submission_forms" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "submission_entries_workspace_id_instance_id_sender_phone_status_expires_at_idx"
  ON "submission_entries"("workspace_id", "instance_id", "sender_phone", "status", "expires_at");
CREATE INDEX "submission_entries_workspace_id_created_at_idx" ON "submission_entries"("workspace_id", "created_at");

CREATE TABLE "submission_answers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entry_id" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "submission_answers_entry_id_fkey"
      FOREIGN KEY ("entry_id") REFERENCES "submission_entries" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "submission_answers_entry_id_position_key" ON "submission_answers"("entry_id", "position");

ALTER TABLE "auto_reply_rules"
ADD COLUMN "submission_id" TEXT REFERENCES "submission_forms" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
