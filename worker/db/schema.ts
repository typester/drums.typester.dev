import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const patterns = sqliteTable(
  "patterns",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    genre: text("genre").notNull(),
    bpm: integer("bpm").notNull(),
    swing: integer("swing").notNull(),
    bars: integer("bars").notNull(),
    rows: text("rows").notNull(),
    notes: text("notes").notNull().default(""),
    author: text("author").notNull(),
    ownerKeyHash: text("owner_key_hash").notNull(),
    ipHash: text("ip_hash").notNull(),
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
    index("patterns_ip_time").on(t.ipHash, t.createdAt),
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

export type PatternRow = typeof patterns.$inferSelect;
