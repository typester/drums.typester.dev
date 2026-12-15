# Drum Patterns

Share 16-step drum patterns you made, hear them in the browser, and keep your own library of patterns. Each pattern
also lists the keys to press to enter it on the M-VAVE FM-1 running the Skiff firmware.

Open it at https://drums.typester.dev.

## Use it

- **Browse** lists the shared patterns by genre, newest or most liked first. Play one, like it, or save a copy to
  your library.
- **My library** keeps your patterns in your browser only. Click the grid or type a line such as `BD 1 5 9 13`
  (`13^` is an accent, `15x3` a roll) to write one. Export saves them all to a file, Import brings them back.
- **Publish** a pattern you made yourself with its Public switch. Published patterns are
  [CC0](https://creativecommons.org/publicdomain/zero/1.0/): anyone may use them for anything. There are no
  accounts; the browser that published a pattern can update or unpublish it.

Please publish only patterns you made, never ones copied from a book, a sample pack or another collection.

## How it works

A React app and a Cloudflare Worker with a D1 database. The Worker serves the app and a small JSON API under
`/api`; it keeps a salted hash of the visitor's IP for rate limits and votes, never the address. The drums are
synthesized in the browser with the Web Audio API, so there are no samples.

## Develop

```
npm ci
npm run db:migrate:local
npm run dev        # http://localhost:5175, with a local database
npm test
```

Cloudflare's Turnstile test key is used locally, so the human check always passes.

## License

The code is MIT. Published patterns are CC0.
