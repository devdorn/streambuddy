CREATE TABLE "availability" (
	"title_id" integer NOT NULL,
	"provider" text NOT NULL,
	"url" text,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "availability_title_id_provider_pk" PRIMARY KEY("title_id","provider")
);
--> statement-breakpoint
CREATE TABLE "hide_rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"profile_id" integer NOT NULL,
	"kind" text NOT NULL,
	"value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"unrated_passes_min_rating" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ratings" (
	"title_id" integer PRIMARY KEY NOT NULL,
	"imdb_rating" real,
	"imdb_votes" integer,
	"imdb_updated_at" timestamp with time zone,
	"rt_score" integer,
	"certified_fresh" boolean,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"trigger" text DEFAULT 'schedule' NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"stats" jsonb,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "titles" (
	"id" serial PRIMARY KEY NOT NULL,
	"jw_id" text NOT NULL,
	"type" text NOT NULL,
	"tmdb_id" integer,
	"jw_path" text,
	"imdb_id" text,
	"original_title" text NOT NULL,
	"original_language" text,
	"title_en" text,
	"title_de" text,
	"overview_en" text,
	"year" integer,
	"runtime_min" integer,
	"seasons" integer,
	"genres" text[] DEFAULT '{}' NOT NULL,
	"directors" text[] DEFAULT '{}' NOT NULL,
	"cast" text[] DEFAULT '{}' NOT NULL,
	"poster_path" text,
	"popularity" real DEFAULT 0 NOT NULL,
	"available" boolean DEFAULT true NOT NULL,
	"last_seen_at" timestamp with time zone,
	"enriched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_title_state" (
	"profile_id" integer NOT NULL,
	"title_id" integer NOT NULL,
	"favorite" boolean DEFAULT false NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"watchlist" boolean DEFAULT false NOT NULL,
	"watched" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_title_state_profile_id_title_id_pk" PRIMARY KEY("profile_id","title_id")
);
--> statement-breakpoint
ALTER TABLE "availability" ADD CONSTRAINT "availability_title_id_titles_id_fk" FOREIGN KEY ("title_id") REFERENCES "public"."titles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hide_rules" ADD CONSTRAINT "hide_rules_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_title_id_titles_id_fk" FOREIGN KEY ("title_id") REFERENCES "public"."titles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_title_state" ADD CONSTRAINT "user_title_state_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_title_state" ADD CONSTRAINT "user_title_state_title_id_titles_id_fk" FOREIGN KEY ("title_id") REFERENCES "public"."titles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "availability_provider_idx" ON "availability" USING btree ("provider");--> statement-breakpoint
CREATE UNIQUE INDEX "titles_jw_uq" ON "titles" USING btree ("jw_id");--> statement-breakpoint
CREATE INDEX "titles_imdb_idx" ON "titles" USING btree ("imdb_id");--> statement-breakpoint
CREATE INDEX "titles_popularity_idx" ON "titles" USING btree ("popularity");