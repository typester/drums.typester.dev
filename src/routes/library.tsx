import { createFileRoute } from "@tanstack/react-router";
import {
  CloudAlertIcon,
  CloudCheckIcon,
  CloudOffIcon,
  DownloadIcon,
  type LucideIcon,
  MonitorIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  UploadIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LibraryCard } from "@/components/pattern-cards";
import { PatternEditor } from "@/components/pattern-editor";
import { LIBRARY_MAX } from "@/lib/library-pattern";
import { shownName } from "@/lib/pattern";
import { type LibraryPattern, library, useLibrary } from "@/lib/library-store";
import { type SyncStatus, useLibrarySync } from "@/lib/library-sync";
import { useTitle } from "@/lib/use-title";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/library")({
  component: Library,
});

const UNSORTED = "Unsorted";
const sortItems = [
  { value: "added", label: "Added" },
  { value: "name", label: "Name" },
];

const SYNC: Record<SyncStatus, { icon: LucideIcon; text: string; className?: string }> = {
  local: { icon: MonitorIcon, text: "Only in this browser" },
  syncing: { icon: RefreshCwIcon, text: "Syncing..." },
  saved: { icon: CloudCheckIcon, text: "Saved to your account" },
  waiting: { icon: CloudOffIcon, text: "Not saved to your account yet", className: "text-amber-300" },
  full: {
    icon: CloudAlertIcon,
    text: `Your library is full (${LIBRARY_MAX.toLocaleString("en-US")} patterns)`,
    className: "text-destructive",
  },
};

function SyncLine() {
  const status = useLibrarySync();
  const { icon: Icon, text, className } = SYNC[status];
  return (
    <p className={cn("mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground", className)}>
      <Icon className={cn("size-3.5 shrink-0", status === "syncing" && "animate-spin")} />
      <span className="truncate">{text}</span>
    </p>
  );
}

function sectionOf(p: LibraryPattern) {
  return p.section || UNSORTED;
}

function bySection(a: string, b: string) {
  if (a === UNSORTED) return 1;
  if (b === UNSORTED) return -1;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

function Library() {
  const { patterns, prefs } = useLibrary();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<{ p: LibraryPattern; isNew: boolean; n: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const filter = prefs.filter;
  useTitle("My library");

  const counts = new Map<string, number>();
  for (const p of patterns) counts.set(sectionOf(p), (counts.get(sectionOf(p)) ?? 0) + 1);
  const sections = [...counts.keys()].sort(bySection);
  const activeFilter = filter.startsWith("sec:") && !counts.has(filter.slice(4)) ? "all" : filter;

  const q = search.trim().toLowerCase();
  const visible = patterns
    .filter((p) => {
      if (activeFilter === "fav" && !p.favorite) return false;
      if (activeFilter === "public" && !p.published) return false;
      if (activeFilter.startsWith("sec:") && sectionOf(p) !== activeFilter.slice(4)) return false;
      if (q && !`${shownName(p.name)} ${p.section} ${p.source} ${p.notes}`.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) =>
      prefs.sort === "name"
        ? shownName(a.name).localeCompare(shownName(b.name), undefined, { numeric: true, sensitivity: "base" })
        : a.created.localeCompare(b.created),
    );
  const groups = new Map<string, LibraryPattern[]>();
  for (const p of visible) {
    const k = sectionOf(p);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(p);
  }
  const title =
    activeFilter === "fav" ? "Favorites" : activeFilter === "public" ? "Public" : activeFilter.startsWith("sec:") ? activeFilter.slice(4) : "All";

  function newPattern() {
    const now = new Date().toISOString();
    const section = activeFilter.startsWith("sec:") && activeFilter.slice(4) !== UNSORTED ? activeFilter.slice(4) : "";
    setEditing({
      p: { id: library.newId(), name: "", section, source: "", notes: "", bpm: 120, swing: 0, bars: 1, rows: {}, favorite: false, created: "", updated: now },
      isNew: true,
      n: Date.now(),
    });
  }

  function exportAll() {
    const blob = new Blob([library.exportJson()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    const pad = (x: number) => String(x).padStart(2, "0");
    a.download = `drum-patterns-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
    toast.success(`Exported ${patterns.length} pattern${patterns.length === 1 ? "" : "s"}`);
  }

  async function importFile(f: File) {
    try {
      const r = library.importText(await f.text());
      toast.success(`Imported ${r.added + r.replaced} pattern${r.added + r.replaced === 1 ? "" : "s"}${r.replaced ? ` (${r.replaced} replaced)` : ""}`);
    } catch (e) {
      toast.error(e instanceof SyntaxError ? "That file is not JSON" : e instanceof Error ? e.message : "Could not import it");
    }
  }

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-0 md:flex-row">
      <aside className="border-b px-3 py-4 md:sticky md:top-14 md:h-[calc(100dvh-3.5rem)] md:w-56 md:shrink-0 md:overflow-y-auto md:border-r md:border-b-0">
        <div className="flex flex-wrap gap-1 md:flex-col md:flex-nowrap">
          <NavItem active={activeFilter === "all"} label="All" n={patterns.length} onClick={() => library.setPrefs({ filter: "all" })} />
          <NavItem
            active={activeFilter === "fav"}
            label="Favorites"
            n={patterns.filter((p) => p.favorite).length}
            onClick={() => library.setPrefs({ filter: "fav" })}
          />
          <NavItem
            active={activeFilter === "public"}
            label="Public"
            n={patterns.filter((p) => p.published).length}
            onClick={() => library.setPrefs({ filter: "public" })}
          />
          {sections.length > 0 && (
            <div className="mt-4 mb-1 hidden px-2.5 text-[11px] font-semibold tracking-wider text-muted-foreground/70 uppercase md:block">
              Sections
            </div>
          )}
          {sections.map((s) => (
            <NavItem key={s} active={activeFilter === `sec:${s}`} label={s} n={counts.get(s) ?? 0} onClick={() => library.setPrefs({ filter: `sec:${s}` })} />
          ))}
        </div>
      </aside>

      <section className="min-w-0 flex-1 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-auto min-w-0">
            <h1 className="truncate text-xl font-semibold">{title}</h1>
            <SyncLine />
          </div>
          <div className="relative w-full sm:w-56">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" className="pl-8" />
          </div>
          <Select items={sortItems} value={prefs.sort} onValueChange={(v) => library.setPrefs({ sort: v === "name" ? "name" : "added" })}>
            <SelectTrigger className="w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sortItems.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={() => fileRef.current?.click()}>
            <UploadIcon />
            <span className="max-sm:sr-only">Import</span>
          </Button>
          <Button variant="outline" onClick={exportAll} disabled={!patterns.length}>
            <DownloadIcon />
            <span className="max-sm:sr-only">Export</span>
          </Button>
          <Button onClick={newPattern}>
            <PlusIcon />
            New
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void importFile(f);
            }}
          />
        </div>

        {patterns.length === 0 ? (
          <p className="py-20 text-center text-muted-foreground">No patterns yet.</p>
        ) : visible.length === 0 ? (
          <p className="py-20 text-center text-muted-foreground">No matches.</p>
        ) : (
          [...groups.keys()].sort(bySection).map((name) => (
            <div key={name}>
              {!activeFilter.startsWith("sec:") && (
                <h2 className="mt-6 mb-2.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">{name}</h2>
              )}
              <div className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-3", activeFilter.startsWith("sec:") && "mt-5")}>
                {groups.get(name)!.map((p) => (
                  <LibraryCard
                    key={p.id}
                    p={p}
                    onOpen={() => setEditing({ p, isNew: false, n: Date.now() })}
                    onToggleFavorite={() => library.put({ ...p, favorite: !p.favorite })}
                  />
                ))}
              </div>
            </div>
          ))
        )}
      </section>

      {editing && (
        <PatternEditor
          key={editing.n}
          pattern={editing.p}
          isNew={editing.isNew}
          onClose={() => setEditing(null)}
          onOpenPattern={(p) => setEditing({ p, isNew: false, n: Date.now() })}
        />
      )}
    </div>
  );
}

function NavItem({ active, label, n, onClick }: { active: boolean; label: string; n: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors md:w-full",
        active ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <span className="truncate">{label}</span>
      <span className="text-xs tabular-nums opacity-70">{n}</span>
    </button>
  );
}
