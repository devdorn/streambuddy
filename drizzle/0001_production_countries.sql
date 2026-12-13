ALTER TABLE "titles" ADD COLUMN "production_countries" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "countries_at" timestamp with time zone;