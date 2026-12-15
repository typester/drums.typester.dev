import { Link, Outlet, createRootRoute } from "@tanstack/react-router";
import { AppHeader } from "@/components/app-header";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

export const Route = createRootRoute({
  component: Root,
  notFoundComponent: () => (
    <div className="mx-auto max-w-xl px-6 py-24 text-center">
      <h1 className="text-xl font-semibold">Nothing here</h1>
      <p className="mt-2 text-muted-foreground">
        <Link to="/" className="underline">
          Browse the patterns
        </Link>
      </p>
    </div>
  ),
});

function Root() {
  return (
    <TooltipProvider>
      <div className="flex min-h-dvh flex-col">
        <AppHeader />
        <main className="flex-1">
          <Outlet />
        </main>
        <footer className="border-t">
          <div className="mx-auto flex max-w-7xl flex-wrap gap-x-4 gap-y-1 px-4 py-5 text-xs text-muted-foreground sm:px-6">
            <span>Published patterns are CC0: anyone may use them.</span>
            <Link to="/about" className="hover:text-foreground">
              About
            </Link>
            <a href="https://github.com/typester/drums.typester.dev" className="hover:text-foreground">
              Source
            </a>
          </div>
        </footer>
      </div>
      <Toaster position="bottom-center" />
    </TooltipProvider>
  );
}
