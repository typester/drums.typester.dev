import { Link, createFileRoute } from "@tanstack/react-router";
import { useTitle } from "@/lib/use-title";

export const Route = createFileRoute("/about")({
  component: About,
});

function About() {
  useTitle("About");
  return (
    <article className="mx-auto max-w-2xl px-4 py-10 text-[15px] leading-relaxed sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">About Drum Patterns</h1>
      <p className="mt-4 text-muted-foreground">
        A place to share 16-step drum patterns you made, hear them in the browser, and keep your own. Every pattern is a
        grid you can play and copy into your library, with the keys to press on a groovebox.
      </p>

      <h2 className="mt-8 text-lg font-semibold">Your library</h2>
      <p className="mt-2 text-muted-foreground">
        <Link to="/library" className="text-foreground underline">
          My library
        </Link>{" "}
        keeps your patterns in this browser. Sign in, and it is kept with your account too: the same library in every browser
        where you sign in, seen by you alone. Signing in brings the patterns this browser already has into it. Nothing in
        your library is public unless you publish it. Export writes them all to a file you can import again, here or in
        another browser.
      </p>

      <h2 className="mt-8 text-lg font-semibold">Publishing</h2>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-muted-foreground">
        <li>Publish only patterns you made yourself, never ones copied from a book, a sample pack or another collection.</li>
        <li>
          A published pattern is{" "}
          <a href="https://creativecommons.org/publicdomain/zero/1.0/" className="text-foreground underline" target="_blank" rel="noopener">
            CC0
          </a>
          : anyone may play, copy, change and use it, for anything, without asking.
        </li>
        <li>
          Publishing needs an account: sign in with your email. The name you choose for this site is shown with your
          patterns; you can change it from your account menu, and only one person can have a name.
        </li>
        <li>Browsing, playing and liking need no account, nor does a library kept in one browser.</li>
        <li>Anyone can report a pattern; after a few reports it is hidden until it is looked at.</li>
      </ul>

      <h2 className="mt-8 text-lg font-semibold">Privacy</h2>
      <p className="mt-2 text-muted-foreground">
        Accounts are handled by Clerk, which keeps your email address for signing in; this site keeps your account's id,
        the name you choose and, once you sign in, your library. For likes and reports it keeps a salted hash of your IP address, to stop double votes, never
        the address itself. Page views are counted without cookies, by path only.
      </p>

      <h2 className="mt-8 text-lg font-semibold">The keys on Skiff</h2>
      <p className="mt-2 text-muted-foreground">
        Each pattern lists the keys to press on the M-VAVE FM-1 running{" "}
        <a href="https://illuminus5.github.io/skiff/" className="text-foreground underline" target="_blank" rel="noopener">
          Skiff
        </a>
        : a black key picks the drum lane, the white keys are the steps. More devices may follow.
      </p>

      <h2 className="mt-8 text-lg font-semibold">Credits</h2>
      <p className="mt-2 text-muted-foreground">
        The drums are synthesized in your browser with the Web Audio API.{" "}
        <a href="https://github.com/typester/drums.typester.dev" className="text-foreground underline">
          The source
        </a>{" "}
        is MIT licensed.
      </p>
    </article>
  );
}
