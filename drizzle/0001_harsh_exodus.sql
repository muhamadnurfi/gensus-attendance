ALTER TABLE "participants" ADD COLUMN "batch" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_participants_batch" ON "participants" USING btree ("batch");--> statement-breakpoint
ALTER TABLE "participants" ADD CONSTRAINT "chk_participants_batch_positive" CHECK ("participants"."batch" >= 1);--> statement-breakpoint
UPDATE "participants" AS p
SET "participant_id" = CASE
  WHEN CAST(SUBSTRING(p."participant_id" FROM '^GNS-0*([1-9][0-9]*)$') AS INTEGER) < 10
    THEN 'GNS-0' || CAST(SUBSTRING(p."participant_id" FROM '^GNS-0*([1-9][0-9]*)$') AS INTEGER)::text
  ELSE 'GNS-' || CAST(SUBSTRING(p."participant_id" FROM '^GNS-0*([1-9][0-9]*)$') AS INTEGER)::text
END
WHERE p."participant_id" ~ '^GNS-0*[1-9][0-9]*$'
  AND p."participant_id" <> CASE
    WHEN CAST(SUBSTRING(p."participant_id" FROM '^GNS-0*([1-9][0-9]*)$') AS INTEGER) < 10
      THEN 'GNS-0' || CAST(SUBSTRING(p."participant_id" FROM '^GNS-0*([1-9][0-9]*)$') AS INTEGER)::text
    ELSE 'GNS-' || CAST(SUBSTRING(p."participant_id" FROM '^GNS-0*([1-9][0-9]*)$') AS INTEGER)::text
  END
  AND NOT EXISTS (
    SELECT 1 FROM "participants" p2
    WHERE p2."id" <> p."id"
      AND p2."participant_id" = CASE
        WHEN CAST(SUBSTRING(p."participant_id" FROM '^GNS-0*([1-9][0-9]*)$') AS INTEGER) < 10
          THEN 'GNS-0' || CAST(SUBSTRING(p."participant_id" FROM '^GNS-0*([1-9][0-9]*)$') AS INTEGER)::text
        ELSE 'GNS-' || CAST(SUBSTRING(p."participant_id" FROM '^GNS-0*([1-9][0-9]*)$') AS INTEGER)::text
      END
  );
