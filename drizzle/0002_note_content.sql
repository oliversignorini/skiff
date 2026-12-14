ALTER TABLE "notes" ADD COLUMN "content" jsonb;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_content_object" CHECK (jsonb_typeof("notes"."content") = 'object');