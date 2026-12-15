import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Turnstile } from "@/components/turnstile";
import { publishPattern } from "@/lib/api";
import { GENRES, type GenreId } from "@/lib/genres";
import { type LibraryPattern, library } from "@/lib/library-store";
import { LIMITS, containsUrl, sparseRows } from "@/lib/pattern";

const genreItems = GENRES.map((g) => ({ value: g.id, label: g.label }));

export function PublishDialog({
  pattern,
  open,
  onOpenChange,
  onPublished,
}: {
  pattern: LibraryPattern;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPublished: (p: LibraryPattern) => void;
}) {
  const [genre, setGenre] = useState<GenreId | null>(null);
  const [author, setAuthor] = useState(() => library.getSnapshot().prefs.author);
  const [madeIt, setMadeIt] = useState(false);
  const [cc0, setCc0] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const authorTrim = author.trim();
  const nameTooLong = pattern.name.length > LIMITS.name;
  const problem = nameTooLong
    ? `The name is too long to publish (${LIMITS.name} characters at most)`
    : containsUrl(pattern.name) || containsUrl(authorTrim)
      ? "Names can't contain a link"
      : null;
  const ready = !!genre && !!authorTrim && madeIt && cc0 && !!token && !problem && !busy;

  async function publish() {
    if (!ready || !genre || !token) return;
    setBusy(true);
    try {
      const res = await publishPattern({
        name: pattern.name,
        genre,
        author: authorTrim,
        notes: "",
        bpm: pattern.bpm,
        swing: pattern.swing,
        bars: pattern.bars,
        rows: sparseRows(pattern.rows),
        madeIt: true,
        cc0: true,
        turnstileToken: token,
      });
      library.setPrefs({ author: authorTrim });
      const next: LibraryPattern = {
        ...pattern,
        published: { id: res.id, ownerKey: res.ownerKey, genre, author: authorTrim, at: new Date().toISOString() },
      };
      library.put(next);
      onPublished(next);
      onOpenChange(false);
      toast.success("Published", {
        action: { label: "Open", onClick: () => window.open(`/p/${res.id}`, "_blank") },
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not publish");
      setToken(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Publish "{pattern.name}"</DialogTitle>
          <DialogDescription>Anyone can find, play and copy a published pattern.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>Genre</Label>
              <Select items={genreItems} value={genre} onValueChange={(v) => setGenre(v as GenreId)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Pick one" />
                </SelectTrigger>
                <SelectContent>
                  {genreItems.map((g) => (
                    <SelectItem key={g.value} value={g.value}>
                      {g.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="pub-author">Your name</Label>
              <Input id="pub-author" value={author} maxLength={LIMITS.author} onChange={(e) => setAuthor(e.target.value)} />
            </div>
          </div>
          <label className="flex items-start gap-2.5 text-sm">
            <Checkbox checked={madeIt} onCheckedChange={(v) => setMadeIt(v === true)} className="mt-0.5" />
            <span>I made this pattern myself. It is not copied from a book, a sample pack or another collection.</span>
          </label>
          <label className="flex items-start gap-2.5 text-sm">
            <Checkbox checked={cc0} onCheckedChange={(v) => setCc0(v === true)} className="mt-0.5" />
            <span>
              Anyone may use it freely (
              <a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener" className="underline">
                CC0
              </a>
              ).
            </span>
          </label>
          {open && <Turnstile onToken={setToken} />}
          {problem && <p className="text-sm text-destructive">{problem}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!ready} onClick={publish}>
            {busy ? "Publishing..." : "Publish"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
