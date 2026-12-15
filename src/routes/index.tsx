import { useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SearchIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PublicCard } from "@/components/pattern-cards";
import { listPatterns } from "@/lib/api";
import type { Sort } from "@/lib/api-types";
import { GENRES, isGenre } from "@/lib/genres";
import { useVotes } from "@/lib/votes";
import { useTitle } from "@/lib/use-title";
import { cn } from "@/lib/utils";

interface BrowseSearch {
  genre?: string;
  q?: string;
  sort?: Sort;
}

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>): BrowseSearch => ({
    genre: isGenre(s.genre) ? s.genre : undefined,
    q: typeof s.q === "string" && s.q.trim() ? s.q.slice(0, 60) : undefined,
    sort: s.sort === "popular" ? "popular" : undefined,
  }),
  component: Browse,
});

function Browse() {
  const { genre, q, sort = "new" } = Route.useSearch();
  const navigate = useNavigate({ from: "/" });
  const [text, setText] = useState(q ?? "");
  const votes = useVotes();
  useTitle(null);

  useEffect(() => {
    const t = setTimeout(() => {
      const next = text.trim() || undefined;
      if (next !== q) void navigate({ search: (s: BrowseSearch) => ({ ...s, q: next }), replace: true });
    }, 300);
    return () => clearTimeout(t);
  }, [text, q, navigate]);

  const query = useInfiniteQuery({
    queryKey: ["patterns", genre ?? "", q ?? "", sort],
    queryFn: ({ pageParam }) => listPatterns({ genre, q, sort, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
  });

  const items = query.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold">Shared patterns</h1>
        <div className="relative w-full sm:w-72">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search names" className="pl-8" />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        <GenreChip active={!genre} onClick={() => navigate({ search: (s: BrowseSearch) => ({ ...s, genre: undefined }) })}>
          All
        </GenreChip>
        {GENRES.map((g) => (
          <GenreChip
            key={g.id}
            active={genre === g.id}
            onClick={() => navigate({ search: (s: BrowseSearch) => ({ ...s, genre: g.id }) })}
          >
            {g.label}
          </GenreChip>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-sm text-muted-foreground">
          {query.isPending ? "Loading..." : `${items.length}${query.hasNextPage ? "+" : ""} pattern${items.length === 1 ? "" : "s"}`}
        </span>
        <ToggleGroup
          variant="outline"
          size="sm"
          spacing={0}
          value={[sort]}
          onValueChange={(v: unknown[]) =>
            v[0] && navigate({ search: (s: BrowseSearch) => ({ ...s, sort: v[0] === "popular" ? "popular" : undefined }) })
          }
        >
          <ToggleGroupItem value="new">New</ToggleGroupItem>
          <ToggleGroupItem value="popular">Popular</ToggleGroupItem>
        </ToggleGroup>
      </div>

      {query.isError ? (
        <p className="py-20 text-center text-muted-foreground">
          Could not load the patterns.{" "}
          <button type="button" className="underline" onClick={() => query.refetch()}>
            Try again
          </button>
        </p>
      ) : query.isPending ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="py-20 text-center text-muted-foreground">{q || genre ? "No matches." : "No patterns yet."}</p>
      ) : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((p) => (
              <PublicCard key={p.id} p={p} liked={votes.liked.includes(p.id)} />
            ))}
          </div>
          {query.hasNextPage && (
            <div className="mt-6 flex justify-center">
              <Button variant="outline" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
                {query.isFetchingNextPage ? "Loading..." : "Load more"}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function GenreChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-sm transition-colors",
        active ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:border-foreground/30 hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
