import { genreLabel } from "../src/lib/genres";
import { shownName } from "../src/lib/pattern";

function attr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export interface PageMeta {
  name: string;
  genre: string;
  bpm: number;
  author: string;
  url: string;
}

/** Puts the pattern's name into the SPA's index.html, so a shared link shows it. */
export function withPatternMeta(res: Response, meta: PageMeta): Response {
  const name = shownName(meta.name);
  const title = `${name} - Drum Patterns`;
  const desc = `${genreLabel(meta.genre)}, ${meta.bpm} BPM, by ${meta.author}. Play it in your browser.`;
  const tags = [
    `<meta property="og:title" content="${attr(name)}">`,
    `<meta property="og:description" content="${attr(desc)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:url" content="${attr(meta.url)}">`,
    `<meta property="og:site_name" content="Drum Patterns">`,
    `<meta name="twitter:card" content="summary">`,
  ].join("");
  return new HTMLRewriter()
    .on("title", {
      element(e) {
        e.setInnerContent(title);
      },
    })
    .on('meta[name="description"]', {
      element(e) {
        e.setAttribute("content", desc);
      },
    })
    .on("head", {
      element(e) {
        e.append(tags, { html: true });
      },
    })
    .transform(res);
}
