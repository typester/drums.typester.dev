import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** People who publish. `id` is the Clerk user id; `name` is the one shown on this site. */
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  nameKey: text("name_key").notNull().unique(),
  agreedAt: integer("agreed_at"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const patterns = sqliteTable(
  "patterns",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    genre: text("genre").notNull(),
    bpm: integer("bpm").notNull(),
    swing: integer("swing").notNull(),
    bars: integer("bars").notNull(),
    rows: text("rows").notNull(),
    notes: text("notes").notNull().default(""),
    likes: integer("likes").notNull().default(0),
    reports: integer("reports").notNull().default(0),
    hidden: integer("hidden").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    index("patterns_new").on(t.hidden, t.createdAt),
    index("patterns_genre_new").on(t.hidden, t.genre, t.createdAt),
    index("patterns_popular").on(t.hidden, t.likes, t.createdAt),
    index("patterns_user_time").on(t.userId, t.createdAt),
  ],
);

export const likes = sqliteTable(
  "likes",
  {
    patternId: text("pattern_id").notNull(),
    voterHash: text("voter_hash").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.patternId, t.voterHash] })],
);

export const reports = sqliteTable(
  "reports",
  {
    patternId: text("pattern_id").notNull(),
    reporterHash: text("reporter_hash").notNull(),
    reason: text("reason").notNull().default(""),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.patternId, t.reporterHash] })],
);

/**
 * A signed-in account's library, one row per pattern. `data` is the library pattern's JSON, empty once deleted (the
 * row stays, so other browsers learn of the delete). `changed_at` is when the browser made the change: the later
 * change wins. `rev` counts the account's changes, so a browser asks only for what came after the last it saw.
 */
export const library = sqliteTable(
  "library",
  {
    userId: text("user_id").notNull(),
    id: text("id").notNull(),
    data: text("data").notNull().default(""),
    deleted: integer("deleted").notNull().default(0),
    changedAt: integer("changed_at").notNull(),
    rev: integer("rev").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] }), index("library_user_rev").on(t.userId, t.rev)],
);

export type PatternRow = typeof patterns.$inferSelect;
export type UserRow = typeof users.$inferSelect;
export type LibraryRow = typeof library.$inferSelect;
