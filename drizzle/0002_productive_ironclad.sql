CREATE TABLE "migration_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"entity_type" text NOT NULL,
	"source_key" text NOT NULL,
	"target_id" uuid,
	"outcome" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "migration_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_key" text NOT NULL,
	"target_env" text NOT NULL,
	"mode" text NOT NULL,
	"status" text NOT NULL,
	"source_files" jsonb NOT NULL,
	"summary" jsonb NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "sessions" DROP CONSTRAINT "chk_sessions_time_order";--> statement-breakpoint
ALTER TABLE "participants" ALTER COLUMN "group_name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "sessions" ALTER COLUMN "start_time" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "sessions" ALTER COLUMN "end_time" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "migration_records" ADD CONSTRAINT "migration_records_run_id_migration_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."migration_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_migration_records_entity_source" ON "migration_records" USING btree ("entity_type","source_key");--> statement-breakpoint
CREATE INDEX "idx_migration_records_run_id" ON "migration_records" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "idx_migration_records_target_id" ON "migration_records" USING btree ("target_id");--> statement-breakpoint
CREATE INDEX "idx_migration_runs_batch_key" ON "migration_runs" USING btree ("batch_key");--> statement-breakpoint
CREATE INDEX "idx_migration_runs_started_at" ON "migration_runs" USING btree ("started_at");--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "chk_sessions_time_order" CHECK (("sessions"."start_time" IS NULL AND "sessions"."end_time" IS NULL) OR ("sessions"."start_time" IS NOT NULL AND "sessions"."end_time" IS NOT NULL AND "sessions"."end_time" > "sessions"."start_time"));