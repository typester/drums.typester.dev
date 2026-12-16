import { ClerkProvider } from "@clerk/react";
import { shadcn } from "@clerk/ui/themes";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createRouter } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ClerkTokenBridge } from "./lib/account";
import { LibrarySyncBridge } from "./lib/library-sync";
import { startAnalytics } from "./lib/analytics";
import { routeTree } from "./routeTree.gen";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } },
});

const router = createRouter({ routeTree, defaultPreload: "intent", scrollRestoration: true });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

startAnalytics(router);

/** Clerk's moves after signing in or out go through the router, so the page isn't reloaded in the middle of a task. */
function clerkNavigate(to: string, replace: boolean) {
  const url = new URL(to, window.location.href);
  if (url.origin !== window.location.origin) {
    window.location.assign(url.href);
    return;
  }
  return router.navigate({ href: url.pathname + url.search + url.hash, replace });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ClerkProvider
      publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}
      appearance={{ theme: shadcn }}
      routerPush={(to) => clerkNavigate(to, false)}
      routerReplace={(to) => clerkNavigate(to, true)}
    >
      <QueryClientProvider client={queryClient}>
        <ClerkTokenBridge />
        <LibrarySyncBridge />
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ClerkProvider>
  </StrictMode>,
);
