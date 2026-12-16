CREATE TABLE "meal_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"description" text NOT NULL,
	"photo" text,
	"occurred_at" timestamp with time zone NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meal_entries_kind" CHECK ("meal_entries"."kind" in ('cafe', 'almoco', 'lanche', 'jantar', 'ceia', 'outro')),
	CONSTRAINT "meal_entries_description" CHECK (char_length("meal_entries"."description") between 1 and 300),
	CONSTRAINT "meal_entries_photo" CHECK ("meal_entries"."photo" IS NULL OR (length("meal_entries"."photo") <= 150000 AND "meal_entries"."photo" LIKE 'data:image/jpeg%'))
);
--> statement-breakpoint
CREATE TABLE "symptom_custom_kinds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"label" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "symptom_custom_kinds_label" CHECK (char_length("symptom_custom_kinds"."label") between 1 and 40)
);
--> statement-breakpoint
ALTER TABLE "symptom_entries" DROP CONSTRAINT "symptom_entries_kind";--> statement-breakpoint
ALTER TABLE "symptom_entries" ADD COLUMN "custom_kind_id" uuid;--> statement-breakpoint
ALTER TABLE "symptom_entries" ADD COLUMN "meal_entry_id" uuid;--> statement-breakpoint
ALTER TABLE "meal_entries" ADD CONSTRAINT "meal_entries_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "symptom_custom_kinds" ADD CONSTRAINT "symptom_custom_kinds_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meal_entries_profile_occurred_idx" ON "meal_entries" USING btree ("profile_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "symptom_custom_kinds_user_label_uq" ON "symptom_custom_kinds" USING btree ("user_id",lower("label")) WHERE "symptom_custom_kinds"."archived_at" IS NULL;--> statement-breakpoint
ALTER TABLE "symptom_entries" ADD CONSTRAINT "symptom_entries_custom_kind_id_symptom_custom_kinds_id_fk" FOREIGN KEY ("custom_kind_id") REFERENCES "public"."symptom_custom_kinds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "symptom_entries" ADD CONSTRAINT "symptom_entries_meal_entry_id_meal_entries_id_fk" FOREIGN KEY ("meal_entry_id") REFERENCES "public"."meal_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "symptom_entries" ADD CONSTRAINT "symptom_entries_custom_kind" CHECK (("symptom_entries"."kind" = 'personalizado') = ("symptom_entries"."custom_kind_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "symptom_entries" ADD CONSTRAINT "symptom_entries_kind" CHECK ("symptom_entries"."kind" in ('febre', 'dor', 'nausea', 'tosse', 'humor', 'sono', 'personalizado'));