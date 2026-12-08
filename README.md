# HYPNOMIA VEIL

Mia takes over your browser. A veil over every image and video, a censor over the parts she decides you do not get to see, and, with the Mia Pack, her face where the porn used to be.

Kink tool for adults (18+). Not a parental control and not a safety filter. Over-censoring is part of the fun.

## What this repository is

The free demo of HYPNOMIA VEIL. It works on its own: the veil over pictures and videos, ten zones, three cover styles (Mosaic, Blur, Censor bars), an eye bar, pause, Calm mode and a local counter. Detection runs in your browser.

The paid **Mia Pack** (Patreon / SubscribeStar) unlocks the full version: ten more cover styles with Mia’s face, her stickers and her words, your own mix, her pictures on adult sites, quiz gates, ad takeover, control features and sound. The demo shows a preview of every locked style before you buy. The Pack is one file you import in the settings. No account, no key, no server.

- Code: AGPL-3.0, see `LICENSE`
- Mia images, texts, brand: proprietary, see `LIZENZ-MIA-INHALTE.md`
- Links: https://lnk.bio/Hypnomia

## Install and help

Releases: https://github.com/Hypnomia/hypnomia-veil/releases/latest

Install guides for each browser, the Mia Pack, pause, safety, updates and a FAQ live in [`docs/`](docs/README.md). The same pages are built into the extension and work offline.

## Platforms

Chrome, Edge and Firefox on a computer. Firefox on Android (beta). Orion on iPhone (experimental, untested on a real iPhone). No Safari.

## Privacy

No connection to any Mia server, no analytics, no account. To check a picture, the extension loads it a second time from the page you are on. Chrome and Edge ask GitHub at most once a day whether there is a new version; Firefox updates by itself. Details: [`docs/safety.md`](docs/safety.md).

## Development

German documentation and comments; English interface. See `CLAUDE.md` for the working rules.

Prerequisites for `npm test`:

- Node 22 or newer.
- Firefox installed. The test looks for it in the default macOS location; set `VEIL_FIREFOX_BIN` to the Firefox binary to use another one.
- `geckodriver` in your `PATH`. If it is missing, Selenium Manager downloads it on the first run (needs network access).
- Chromium for Playwright: run `npm run test:setup` once.

Commands: `npm test` runs the unit tests, builds both browsers with test hooks and runs the Chromium and the Firefox tests. All of it must be green.
