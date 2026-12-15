import { useEffect, useRef, useState } from "react";
import { GlobeIcon } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PatternGrid, type Tool } from "@/components/pattern-grid";
import { PlayButton } from "@/components/play-button";
import { PublishDialog } from "@/components/publish-dialog";
import { SkiffKeys } from "@/components/skiff-keys";
import { unpublishPattern, updatePattern } from "@/lib/api";
import { genreLabel } from "@/lib/genres";
import { type LibraryPattern, library, useLibrary } from "@/lib/library-store";
import {
  type Cell,
  type FullRows,
  type InstrumentKey,
  INSTRUMENTS,
  LIMITS,
  MAX_BARS,
  STEPS,
  clampInt,
  fullRows,
  hasHits,
  sparseRows,
} from "@/lib/pattern";
import { player, usePlayhead } from "@/lib/player";
import { parseQuickEntry, toQuickEntry, type QuickEntryError } from "@/lib/quick-entry";
import { cn } from "@/lib/utils";

interface Draft {
  name: string;
  section: string;
  source: string;
  notes: string;
  bpm: number;
  swing: number;
  bars: number;
  rows: FullRows;
}

const barItems = [1, 2, 3, 4].map((n) => ({ value: String(n), label: String(n) }));
const SOURCE = "editor";

function toDraft(p: LibraryPattern): Draft {
  return {
    name: p.name === "Untitled" && !p.created ? "" : p.name,
    section: p.section,
    source: p.source,
    notes: p.notes,
    bpm: p.bpm,
    swing: p.swing,
    bars: p.bars,
    rows: fullRows(p.rows, p.bars),
  };
}

function snapshot(d: Draft): string {
  return JSON.stringify([d.name.trim(), d.section.trim(), d.source.trim(), d.notes.trim(), d.bpm, d.swing, d.bars, sparseRows(d.rows)]);
}

export function PatternEditor({
  pattern,
  isNew,
  onClose,
  onOpenPattern,
}: {
  pattern: LibraryPattern;
  isNew: boolean;
  onClose: () => void;
  onOpenPattern: (p: LibraryPattern) => void;
}) {
  const { patterns } = useLibrary();
  const saved = patterns.find((p) => p.id === pattern.id) ?? pattern;
  const [draft, setDraft] = useState<Draft>(() => toDraft(pattern));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [baseline, setBaseline] = useState(() => snapshot(toDraft(pattern)));
  const [tool, setTool] = useState<Tool>("hit");
  const [muted, setMuted] = useState<ReadonlySet<InstrumentKey>>(new Set());
  const [qe, setQe] = useState(() => toQuickEntry(fullRows(pattern.rows, pattern.bars)));
  const [qeErrors, setQeErrors] = useState<QuickEntryError[]>([]);
  const qeFocused = useRef(false);
  const [confirm, setConfirm] = useState<null | "discard" | "delete" | "unpublish" | "shrink">(null);
  const [pendingBars, setPendingBars] = useState<number | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const playStep = usePlayhead(SOURCE);
  const dirty = snapshot(draft) !== baseline;
  const hits = INSTRUMENTS.some((i) => hasHits(draft.rows[i.key]));
  const sections = [...new Set(patterns.map((p) => p.section).filter(Boolean))].sort();

  useEffect(() => () => {
    if (player.source === SOURCE) player.stop();
  }, []);

  useEffect(() => {
    player.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    if (qeFocused.current) return;
    setQe(toQuickEntry(draft.rows));
    setQeErrors([]);
  }, [draft.rows]);

  function set<K extends keyof Draft>(k: K, v: Draft[K]) {
    setDraft((d) => ({ ...d, [k]: v }));
  }

  function paint(key: InstrumentKey, i: number, value: Cell) {
    setDraft((d) => {
      const row = d.rows[key].slice();
      row[i] = value;
      return { ...d, rows: { ...d.rows, [key]: row } };
    });
  }

  function onQeChange(text: string) {
    setQe(text);
    const res = parseQuickEntry(text);
    setQeErrors(res.errors);
    setDraft((d) => {
      const bars = Math.min(MAX_BARS, Math.max(d.bars, Math.ceil(res.maxStep / STEPS) || 1));
      const rows = fullRows({}, bars);
      for (const [k, m] of Object.entries(res.rows)) {
        for (const [i, v] of m!) if (i < bars * STEPS) rows[k as InstrumentKey][i] = v;
      }
      return { ...d, bars, rows };
    });
  }

  function applyBars(n: number) {
    setDraft((d) => ({ ...d, bars: n, rows: fullRows(d.rows, n) }));
  }

  function changeBars(n: number) {
    const lost = INSTRUMENTS.some((i) => hasHits(draft.rows[i.key].slice(n * STEPS)));
    if (n < draft.bars && lost) {
      setPendingBars(n);
      setConfirm("shrink");
      return;
    }
    applyBars(n);
  }

  function base(): LibraryPattern {
    const now = new Date().toISOString();
    return {
      ...saved,
      name: draft.name.trim() || "Untitled",
      section: draft.section.trim(),
      source: draft.source.trim(),
      notes: draft.notes.trim(),
      bpm: draft.bpm,
      swing: draft.swing,
      bars: draft.bars,
      rows: sparseRows(draft.rows),
      created: isNew ? now : saved.created,
      updated: now,
    };
  }

  async function save(): Promise<LibraryPattern | null> {
    const p = base();
    if (!library.put(p)) {
      toast.error(`Could not save in this browser: ${library.saveError}`);
      return null;
    }
    if (p.published && hits) {
      try {
        await updatePattern(p.published.id, p.published.ownerKey, {
          name: p.name,
          genre: p.published.genre,
          author: p.published.author,
          notes: "",
          bpm: p.bpm,
          swing: p.swing,
          bars: p.bars,
          rows: p.rows,
        });
      } catch (e) {
        toast.error(`Saved here, but the public copy wasn't updated: ${e instanceof Error ? e.message : e}`);
      }
    }
    return p;
  }

  async function onSave() {
    setBusy(true);
    const p = await save();
    setBusy(false);
    if (p) {
      toast.success("Saved");
      onClose();
    }
  }

  function onSaveAsCopy() {
    const now = new Date().toISOString();
    const b = base();
    const copy: LibraryPattern = {
      ...b,
      id: library.newId(),
      name: b.name === saved.name ? `${b.name} copy` : b.name,
      favorite: false,
      published: undefined,
      created: now,
      updated: now,
    };
    if (!library.put(copy)) {
      toast.error(`Could not save in this browser: ${library.saveError}`);
      return;
    }
    toast.success("Saved as a copy");
    onOpenPattern(copy);
  }

  async function onPublicChange(on: boolean) {
    if (on) {
      const p = await save();
      if (p) {
        setBaseline(snapshot(draftRef.current));
        setPublishOpen(true);
      }
    } else {
      setConfirm("unpublish");
    }
  }

  async function unpublish() {
    const pub = saved.published;
    if (!pub) return;
    setBusy(true);
    try {
      await unpublishPattern(pub.id, pub.ownerKey);
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status !== 404) {
        toast.error(e instanceof Error ? e.message : "Could not unpublish");
        setBusy(false);
        return;
      }
    }
    library.put({ ...saved, published: undefined });
    setBusy(false);
    toast.success("Unpublished");
  }

  function requestClose() {
    if (dirty) setConfirm("discard");
    else onClose();
  }

  const published = saved.published;

  return (
    <Dialog open onOpenChange={(o) => !o && requestClose()}>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-[min(1140px,96vw)]" showCloseButton>
        <DialogHeader>
          <DialogTitle>{isNew ? "New pattern" : "Edit pattern"}</DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-[2fr_1.3fr_1.7fr_84px_84px_76px]">
          <Field label="Name" className="col-span-2 md:col-span-1">
            <Input value={draft.name} maxLength={120} placeholder="Untitled" autoFocus={isNew} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label="Section">
            <Input value={draft.section} maxLength={LIMITS.section} list="library-sections" onChange={(e) => set("section", e.target.value)} />
            <datalist id="library-sections">
              {sections.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
          <Field label="Source">
            <Input value={draft.source} maxLength={LIMITS.source} onChange={(e) => set("source", e.target.value)} />
          </Field>
          <Field label="BPM">
            <Input
              type="number"
              min={LIMITS.bpmMin}
              max={LIMITS.bpmMax}
              value={draft.bpm}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (v >= LIMITS.bpmMin && v <= LIMITS.bpmMax) set("bpm", Math.round(v));
              }}
              onBlur={(e) => set("bpm", clampInt(e.target.value, LIMITS.bpmMin, LIMITS.bpmMax, draft.bpm))}
            />
          </Field>
          <Field label="Swing">
            <Input
              type="number"
              min={0}
              max={100}
              value={draft.swing}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (v >= 0 && v <= 100) set("swing", Math.round(v));
              }}
            />
          </Field>
          <Field label="Bars">
            <Select items={barItems} value={String(draft.bars)} onValueChange={(v) => changeBars(Number(v))}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {barItems.map((b) => (
                  <SelectItem key={b.value} value={b.value}>
                    {b.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Notes" className="col-span-2 md:col-span-6">
            <Input value={draft.notes} maxLength={LIMITS.libraryNotes} onChange={(e) => set("notes", e.target.value)} />
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <ToggleGroup
            variant="outline"
            spacing={0}
            value={[tool]}
            onValueChange={(v: unknown[]) => v[0] && setTool(v[0] as Tool)}
          >
            <ToggleGroupItem value="hit">Hit</ToggleGroupItem>
            <ToggleGroupItem value="accent">Accent</ToggleGroupItem>
            <ToggleGroupItem value="roll2">Roll x2</ToggleGroupItem>
            <ToggleGroupItem value="roll3">x3</ToggleGroupItem>
            <ToggleGroupItem value="roll4">x4</ToggleGroupItem>
          </ToggleGroup>
          <PlayButton source={SOURCE} get={() => draftRef.current} muted={muted} label />
        </div>

        <PatternGrid
          rows={draft.rows}
          bars={draft.bars}
          playStep={playStep}
          onPaint={paint}
          tool={tool}
          muted={muted}
          onToggleMute={(k) =>
            setMuted((m) => {
              const n = new Set(m);
              if (n.has(k)) n.delete(k);
              else n.add(k);
              return n;
            })
          }
          allRows
        />

        <div className="grid gap-5 md:grid-cols-2">
          <section className="grid content-start gap-2">
            <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Quick entry</h3>
            <Textarea
              rows={7}
              spellCheck={false}
              value={qe}
              placeholder={"BD 1 5 9 13\nSD 5 13\nCH 3 7 11 15"}
              aria-invalid={qeErrors.length > 0}
              className="font-mono text-[13px] leading-relaxed"
              onFocus={() => (qeFocused.current = true)}
              onBlur={() => {
                qeFocused.current = false;
                if (!qeErrors.length) setQe(toQuickEntry(draftRef.current.rows));
              }}
              onChange={(e) => onQeChange(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              One line per instrument. <code className="rounded bg-muted px-1">13^</code> accent,{" "}
              <code className="rounded bg-muted px-1">15x3</code> roll, 17-32 is bar 2. Or{" "}
              <code className="rounded bg-muted px-1">BD x...x...x...x...</code>
            </p>
            {qeErrors.length > 0 && (
              <ul className="list-disc pl-5 text-xs text-destructive">
                {qeErrors.map((e, i) => (
                  <li key={i}>
                    Line {e.line}: {e.msg}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="grid content-start gap-2">
            <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">On Skiff</h3>
            <SkiffKeys rows={draft.rows} bars={draft.bars} />
          </section>
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/40 px-4 py-3">
          <GlobeIcon className={cn("size-4", published ? "text-primary" : "text-muted-foreground")} />
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-medium">Public</div>
            <div className="text-muted-foreground">
              {published ? (
                <>
                  Published as {genreLabel(published.genre)} by {published.author}.{" "}
                  <a className="underline" href={`/p/${published.id}`} target="_blank" rel="noopener">
                    Open it
                  </a>
                  . Saving updates it.
                </>
              ) : isNew ? (
                "Save the pattern first, then you can publish it."
              ) : (
                "Only you can see it. Turn this on to share a pattern you made."
              )}
            </div>
          </div>
          <Switch checked={!!published} disabled={busy || isNew || (!published && !hits)} onCheckedChange={(v) => onPublicChange(v)} />
        </div>

        <div className="-mx-4 -mb-4 flex flex-wrap justify-between gap-2 rounded-b-xl border-t bg-muted/50 p-4">
          <div className="flex gap-2">
            {!isNew && (
              <>
                <Button variant="outline" onClick={onSaveAsCopy}>
                  Save as copy
                </Button>
                <Button variant="destructive" onClick={() => setConfirm("delete")}>
                  Delete
                </Button>
              </>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={requestClose}>
              Cancel
            </Button>
            <Button onClick={onSave} disabled={busy}>
              Save
            </Button>
          </div>
        </div>

        <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {confirm === "discard" && "Discard your changes?"}
                {confirm === "delete" && `Delete "${saved.name}"?`}
                {confirm === "unpublish" && "Unpublish this pattern?"}
                {confirm === "shrink" && `Remove the hits after step ${(pendingBars ?? 1) * STEPS}?`}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {confirm === "discard" && "The changes to this pattern will be lost."}
                {confirm === "delete" &&
                  (published ? "It is published too: the public copy is taken down first." : "It is removed from this browser.")}
                {confirm === "unpublish" && "It stays in your library; the public page and its likes go away."}
                {confirm === "shrink" && "Fewer bars drop the steps after them."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant={confirm === "shrink" ? "default" : "destructive"}
                onClick={async () => {
                  const what = confirm;
                  setConfirm(null);
                  if (what === "discard") onClose();
                  if (what === "shrink" && pendingBars) applyBars(pendingBars);
                  if (what === "unpublish") await unpublish();
                  if (what === "delete") {
                    if (saved.published) {
                      try {
                        await unpublishPattern(saved.published.id, saved.published.ownerKey);
                      } catch (e) {
                        if ((e as { status?: number }).status !== 404) {
                          toast.error(e instanceof Error ? e.message : "Could not take the public copy down");
                          return;
                        }
                      }
                    }
                    library.remove(saved.id);
                    toast.success("Deleted");
                    onClose();
                  }
                }}
              >
                {confirm === "discard" ? "Discard" : confirm === "delete" ? "Delete" : confirm === "unpublish" ? "Unpublish" : "Remove"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {publishOpen && (
          <PublishDialog
            pattern={library.get(saved.id) ?? saved}
            open={publishOpen}
            onOpenChange={setPublishOpen}
            onPublished={() => undefined}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("grid min-w-0 content-start gap-1.5", className)}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
