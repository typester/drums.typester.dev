import { useAuth } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { meKey, useMe } from "@/lib/account";
import { putMe } from "@/lib/api";
import type { Me } from "@/lib/api-types";
import { USER_NAME, userNameProblem } from "@/lib/user-name";

/**
 * The name shown with your patterns. The first time, it comes with the publishing rules, agreed to once for the
 * account; after that it only renames. Mount it only while open and once the account has loaded, so it starts from
 * the current name. `forPublish`: opened by publishing a pattern, which follows on saving.
 */
export function NameDialog({
  onOpenChange,
  onSaved,
  forPublish = false,
}: {
  onOpenChange: (open: boolean) => void;
  onSaved?: (me: Me) => void;
  forPublish?: boolean;
}) {
  const { userId } = useAuth();
  const me = useMe();
  const first = !me.data?.agreed;
  const queryClient = useQueryClient();
  const [name, setName] = useState(me.data?.name ?? "");
  const [madeIt, setMadeIt] = useState(false);
  const [cc0, setCc0] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const trimmed = name.trim();
  const problem = trimmed ? userNameProblem(trimmed) : null;
  const ready = !!trimmed && !problem && (!first || (madeIt && cc0)) && !busy;

  async function submit() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const res = await putMe(first ? { name: trimmed, madeIt: true, cc0: true } : { name: trimmed });
      queryClient.setQueryData(meKey(userId), res);
      void queryClient.invalidateQueries({ queryKey: ["patterns"] });
      void queryClient.invalidateQueries({ queryKey: ["pattern"] });
      onOpenChange(false);
      onSaved?.(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the name");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{!first ? "Change your name" : forPublish ? "Publish your first pattern" : "Choose your name"}</DialogTitle>
          <DialogDescription>
            {first
              ? "Anyone can find, play and copy a published pattern. These come once, for all your patterns."
              : "Your patterns show the new name right away, and the old one is free for someone else."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="user-name">Your name on this site</Label>
            <Input
              id="user-name"
              value={name}
              maxLength={USER_NAME.max}
              autoComplete="off"
              autoFocus
              aria-invalid={!!problem}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
            />
            <p className="text-xs text-muted-foreground">
              {USER_NAME.min}-{USER_NAME.max} letters, digits, _ or -. One name per person, first come, first served.
            </p>
          </div>
          {first && (
            <>
              <label className="flex items-start gap-2.5 text-sm">
                <Checkbox checked={madeIt} onCheckedChange={(v) => setMadeIt(v === true)} className="mt-0.5" />
                <span>I publish only patterns I made myself, never ones copied from a book, a sample pack or another collection.</span>
              </label>
              <label className="flex items-start gap-2.5 text-sm">
                <Checkbox checked={cc0} onCheckedChange={(v) => setCc0(v === true)} className="mt-0.5" />
                <span>
                  Anyone may use what I publish freely (
                  <a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener" className="underline">
                    CC0
                  </a>
                  ).
                </span>
              </label>
            </>
          )}
          {(problem || error) && <p className="text-sm text-destructive">{problem ?? error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!ready}>
              {busy ? "Saving..." : first && forPublish ? "Publish" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
