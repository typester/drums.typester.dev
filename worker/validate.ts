import { z } from "zod";
import { GENRE_IDS } from "../src/lib/genres";
import { LIBRARY_PUSH_MAX } from "../src/lib/library-pattern";
import { LIMITS, MAX_BARS, cleanRows, containsUrl, hasHits, type Rows } from "../src/lib/pattern";
import { userNameProblem } from "../src/lib/user-name";

const noUrl = (label: string) => (s: string) => !containsUrl(s) || `${label} can't contain a link`;

const text = (label: string, min: number, max: number) =>
  z
    .string()
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(
      z
        .string()
        .min(min, `${label} is required`)
        .max(max, `${label} is too long (${max} characters at most)`)
        .refine((s) => noUrl(label)(s) === true, `${label} can't contain a link`),
    );

const notes = z
  .string()
  .default("")
  .transform((s) => s.trim())
  .pipe(
    z
      .string()
      .max(LIMITS.notes, `Notes are too long (${LIMITS.notes} characters at most)`)
      .refine((s) => !containsUrl(s), "Notes can't contain a link"),
  );

export const patternInput = z
  .object({
    // A pattern may be published without a name, and without a genre, as Other.
    name: text("The name", 0, LIMITS.name),
    genre: z.enum(GENRE_IDS as [string, ...string[]], { error: "Pick a genre" }).default("other"),
    notes,
    bpm: z.number().int().min(LIMITS.bpmMin).max(LIMITS.bpmMax),
    swing: z.number().int().min(0).max(100),
    bars: z.number().int().min(1).max(MAX_BARS),
    rows: z.record(z.string(), z.array(z.number())),
  })
  .transform((v, ctx) => {
    const rows: Rows = cleanRows(v.rows, v.bars);
    if (!Object.values(rows).some((a) => hasHits(a))) {
      ctx.addIssue({ code: "custom", message: "The pattern has no hits" });
      return z.NEVER;
    }
    return { ...v, rows };
  });

/** Choosing a name the first time takes both confirmations; renaming later takes the name alone. */
export const meInput = z.object({
  name: z
    .string()
    .trim()
    .superRefine((s, ctx) => {
      const problem = userNameProblem(s);
      if (problem) ctx.addIssue({ code: "custom", message: `${problem} in your name` });
    }),
  madeIt: z.boolean().optional(),
  cc0: z.boolean().optional(),
});

export const reportInput = z.object({
  reason: z.string().max(200).default(""),
});

/** Changes to a signed-in library: each one the pattern as the browser has it now, or `deleted`. */
export const libraryPush = z.object({
  changes: z
    .array(
      z
        .object({
          id: z.string().min(1).max(64),
          changedAt: z.number().int().nonnegative(),
          deleted: z.literal(true).optional(),
          pattern: z.record(z.string(), z.unknown()).optional(),
        })
        .refine((c) => !!(c.deleted || c.pattern), "A change needs the pattern or deleted"),
    )
    .max(LIBRARY_PUSH_MAX, `At most ${LIBRARY_PUSH_MAX} changes at once`),
});

export function firstIssue(e: z.ZodError): string {
  return e.issues[0]?.message ?? "Invalid request";
}
