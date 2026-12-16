import { useAuth } from "@clerk/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeftIcon, CopyPlusIcon, FlagIcon, HeartIcon, Link2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { PatternGrid } from "@/components/pattern-grid";
import { PlayButton } from "@/components/play-button";
import { SkiffKeys } from "@/components/skiff-keys";
import { ApiRequestError, getPattern, reportPattern, setLike, unpublishPattern } from "@/lib/api";
import { genreLabel } from "@/lib/genres";
import { library } from "@/lib/library-store";
import { fullRows, shownName } from "@/lib/pattern";
import { usePlayhead } from "@/lib/player";
import { setLiked, setReported, useVotes } from "@/lib/votes";
import { useTitle } from "@/lib/use-title";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/p/$id")({
  component: PatternPage,
});

function PatternPage() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const votes = useVotes();
  const source = `pub:${id}`;
  const step = usePlayhead(source);
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { isLoaded, userId } = useAuth();
  // Keyed by the account, so signing in asks again whether it is yours.
  const key = ["pattern", id, isLoaded ? (userId ?? null) : "loading"];
  const query = useQuery({ queryKey: key, queryFn: () => getPattern(id), retry: (n, e) => !(e instanceof ApiRequestError && e.status === 404) && n < 2 });
  const mine = query.data?.mine ?? false;
  useTitle(query.data ? shownName(query.data.name) : null);

  const like = useMutation({
    mutationFn: (on: boolean) => setLike(id, on),
    onSuccess: (r) => {
      setLiked(id, r.liked);
      qc.setQueryData(key, (old: typeof query.data) => (old ? { ...old, likes: r.likes, liked: r.liked } : old));
      void qc.invalidateQueries({ queryKey: ["patterns"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not like it"),
  });

  const report = useMutation({
    mutationFn: () => reportPattern(id, reason.trim()),
    onSuccess: () => {
      setReported(id);
      setReportOpen(false);
      toast.success("Thanks. It will be looked at.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not send the report"),
  });

  const unpublish = useMutation({
    mutationFn: () => unpublishPattern(id),
    onSuccess: () => {
      const local = library.findByPublished(id);
      if (local) library.put({ ...local, published: undefined });
      void qc.invalidateQueries({ queryKey: ["patterns"] });
      toast.success("Unpublished. It is still in your library.");
      void navigate({ to: "/library" });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not unpublish"),
  });

  if (query.isPending) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-6 sm:px-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (query.isError) {
    const gone = query.error instanceof ApiRequestError && query.error.status === 404;
    return (
      <div className="mx-auto max-w-xl px-6 py-24 text-center">
        <h1 className="text-xl font-semibold">{gone ? "This pattern isn't here" : "Could not load it"}</h1>
        <p className="mt-2 text-muted-foreground">
          {gone ? "It may have been unpublished or taken down. " : ""}
          <Link to="/" className="underline">
            Browse the patterns
          </Link>
        </p>
      </div>
    );
  }

  const p = query.data;
  const liked = p.liked || votes.liked.includes(id);
  const reported = votes.reported.includes(id);
  const rows = fullRows(p.rows, p.bars);

  function saveToLibrary() {
    const now = new Date().toISOString();
    const copy = {
      id: library.newId(),
      name: p.name,
      section: genreLabel(p.genre),
      source: `${location.origin}/p/${p.id} by ${p.author}`,
      notes: "",
      bpm: p.bpm,
      swing: p.swing,
      bars: p.bars,
      rows: p.rows,
      favorite: false,
      created: now,
      updated: now,
    };
    if (library.put(copy)) toast.success("Saved to your library", { action: { label: "Open", onClick: () => navigate({ to: "/library" }) } });
    else toast.error(`Could not save in this browser: ${library.saveError}`);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${location.origin}/p/${p.id}`);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy the link");
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" />
        Browse
      </Link>

      <div className="mt-4 flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <h1 className={cn("text-2xl font-semibold tracking-tight break-words", !p.name && "text-muted-foreground")}>{shownName(p.name)}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <Badge variant="secondary">{genreLabel(p.genre)}</Badge>
            <span>{p.bpm} BPM</span>
            {p.swing > 0 && <span>Swing {p.swing}</span>}
            {p.bars > 1 && <span>{p.bars} bars</span>}
            <span>by {p.author}</span>
            <span>{new Date(p.createdAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <PlayButton source={source} get={() => p} label />
          <Button variant="outline" onClick={saveToLibrary}>
            <CopyPlusIcon />
            Save to library
          </Button>
        </div>
      </div>

      <div className="mt-5">
        <PatternGrid rows={rows} bars={p.bars} playStep={step} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant={liked ? "secondary" : "outline"} disabled={like.isPending} onClick={() => like.mutate(!liked)}>
          <HeartIcon className={cn(liked && "fill-kick text-kick")} />
          {p.likes}
        </Button>
        <Button variant="outline" onClick={copyLink}>
          <Link2Icon />
          Copy link
        </Button>
        {mine ? (
          <Button variant="outline" className="ml-auto" disabled={unpublish.isPending} onClick={() => unpublish.mutate()}>
            Unpublish
          </Button>
        ) : (
          <Button variant="ghost" className="ml-auto text-muted-foreground" disabled={reported} onClick={() => setReportOpen(true)}>
            <FlagIcon />
            {reported ? "Reported" : "Report"}
          </Button>
        )}
      </div>

      {p.notes && <p className="mt-5 whitespace-pre-wrap text-sm text-muted-foreground">{p.notes}</p>}

      <section className="mt-8 rounded-xl border bg-card p-4">
        <h2 className="mb-3 text-xs font-semibold tracking-wider text-muted-foreground uppercase">On Skiff</h2>
        <SkiffKeys rows={p.rows} bars={p.bars} />
      </section>

      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Report this pattern</DialogTitle>
            <DialogDescription>
              For a pattern copied from somewhere else, or a name that shouldn't be here. After a few reports it is hidden until
              someone looks at it.
            </DialogDescription>
          </DialogHeader>
          <Textarea value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="What's wrong (optional)" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setReportOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={report.isPending} onClick={() => report.mutate()}>
              Report
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
