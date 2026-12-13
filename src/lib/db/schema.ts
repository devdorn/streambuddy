import {
  pgTable,
  serial,
  integer,
  text,
  real,
  boolean,
  timestamp,
  jsonb,
    primaryKey,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

/** One movie or series, provider-independent. */
export const titles = pgTable(
  "titles",
  {
    id: serial("id").primaryKey(),
    /** JustWatch node id, e.g. "tm92641" (movie) or "ts20233" (show). */
    jwId: text("jw_id").notNull(),
    type: text("type", { enum: ["movie", "tv"] }).notNull(),
    tmdbId: integer("tmdb_id"),
    jwPath: text("jw_path"),
    imdbId: text("imdb_id"),
    originalTitle: text("original_title").notNull(),
    originalLanguage: text("original_language"),
    titleEn: text("title_en"),
    /** Title in the configured country's language (e.g. German for COUNTRY=DE). */
    titleLocal: text("title_local"),
    overviewEn: text("overview_en"),
    year: integer("year"),
    runtimeMin: integer("runtime_min"),
    seasons: integer("seasons"),
    /** Minimum age from the local rating system (FSK 16 → 16, PG-13 → 13); null = unknown. */
    ageRating: integer("age_rating"),
    /** The rating as shown locally, e.g. "16" (FSK), "PG-13", "TV-MA", "12A". */
    ageLabel: text("age_label"),
    genres: text("genres").array().notNull().default([]),
    directors: text("directors").array().notNull().default([]),
    cast: text("cast").array().notNull().default([]),
    /** ISO country codes, e.g. ["JP"] – used by "genre from country" rules (anime). */
    productionCountries: text("production_countries").array().notNull().default([]),
    countriesAt: timestamp("countries_at", { withTimezone: true }),
    posterPath: text("poster_path"),
    popularity: real("popularity").notNull().default(0),
    available: boolean("available").notNull().default(true),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    /** Credits + original title fetched (separate, optional query). */
    enrichedAt: timestamp("enriched_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("titles_jw_uq").on(t.jwId),
    index("titles_imdb_idx").on(t.imdbId),
    index("titles_popularity_idx").on(t.popularity),
  ],
);

/** Which of the subscribed services currently carries a title (flatrate, DE). */
export const availability = pgTable(
  "availability",
  {
    titleId: integer("title_id")
      .notNull()
      .references(() => titles.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    /** Direct link to the title on the service (from JustWatch). */
    url: text("url"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.titleId, t.provider] }), index("availability_provider_idx").on(t.provider)],
);

/** External ratings only (IMDb + Rotten Tomatoes). Portal ratings are never stored. */
export const ratings = pgTable("ratings", {
  titleId: integer("title_id")
    .primaryKey()
    .references(() => titles.id, { onDelete: "cascade" }),
  imdbRating: real("imdb_rating"),
  imdbVotes: integer("imdb_votes"),
  imdbUpdatedAt: timestamp("imdb_updated_at", { withTimezone: true }),
  rtScore: integer("rt_score"),
  certifiedFresh: boolean("certified_fresh"),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
});

/** Phase 1 uses a single profile (id 1); the model is ready for several. */
export const profiles = pgTable("profiles", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  /** When a minimum-rating rule is active: keep titles that have no rating at all? */
  unratedPassesMinRating: boolean("unrated_passes_min_rating").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userTitleState = pgTable(
  "user_title_state",
  {
    profileId: integer("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    titleId: integer("title_id")
      .notNull()
      .references(() => titles.id, { onDelete: "cascade" }),
    favorite: boolean("favorite").notNull().default(false),
    hidden: boolean("hidden").notNull().default(false),
    watchlist: boolean("watchlist").notNull().default(false),
    watched: boolean("watched").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.titleId] })],
);

export const hideRules = pgTable("hide_rules", {
  id: serial("id").primaryKey(),
  profileId: integer("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  /**
   * genre          value "Animation"
   * genre_combo    value "Animation+Kids & Family"      (title has ALL these genres)
   * genre_country  value "Animation|JP,KR,CN,TW,HK"    (genre AND produced in one of the countries)
   */
  kind: text("kind", {
    enum: ["genre", "genre_combo", "genre_country", "min_imdb", "min_rt", "keyword", "person"],
  }).notNull(),
  value: text("value").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const syncRuns = pgTable("sync_runs", {
  id: serial("id").primaryKey(),
  status: text("status", { enum: ["requested", "running", "success", "partial", "failed"] }).notNull(),
  trigger: text("trigger").notNull().default("schedule"),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  stats: jsonb("stats").$type<Record<string, unknown>>(),
  error: text("error"),
});
