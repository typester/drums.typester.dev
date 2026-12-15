interface Umami {
  track: (fn: (p: Record<string, unknown>) => Record<string, unknown>) => void;
}

declare global {
  interface Window {
    umami?: Umami;
  }
}

/**
 * Umami, as on the owner's other sites: no automatic tracking, one pageview per route with the path alone (no query,
 * no hash), and only on the production domain.
 */
export function startAnalytics(router: { subscribe: (event: "onResolved", fn: () => void) => () => void }) {
  const id = import.meta.env.VITE_UMAMI_WEBSITE_ID;
  if (!id) return;
  const send = () => window.umami?.track((p) => ({ ...p, url: location.pathname }));
  const s = document.createElement("script");
  s.defer = true;
  s.src = "https://umami.typester.dev/script.js";
  s.dataset.websiteId = id;
  s.dataset.autoTrack = "false";
  s.dataset.domains = "drums.typester.dev";
  s.onload = send;
  document.head.appendChild(s);
  let last = location.pathname;
  router.subscribe("onResolved", () => {
    if (location.pathname === last) return;
    last = location.pathname;
    send();
  });
}
