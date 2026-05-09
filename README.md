# nomotion

A Chrome extension that disables Notion's slide-change animation and smooth
scrolling. Two independent toggles in the toolbar popup:

| Toggle                    | Default | What it does                                                       |
| ------------------------- | ------- | ------------------------------------------------------------------ |
| **Reduce slide motion**   | ON      | Removes the 300ms slide-change opacity fade in presentation mode   |
| **Disable smooth scroll** | OFF     | Forces all Notion scrolling to jump instantly instead of animating |

Both toggles live in the toolbar popup, are stored in `chrome.storage.sync`,
and apply to every open Notion tab without a reload.

## How it works

### Reduce slide motion

Notion's slide animation isn't driven by a single mechanism. The visible
inline `transition: opacity 0.3s` on `[data-slide-index]` covers the CSS path,
but Notion may _also_ drive the actual opacity tween through the Web
Animations API (`element.animate()`), which CSS cannot stop. Three layers
collapse the fade to instant:

1. **CSS layer** (`content.ts` injects a `<style>`).
   `transition: none !important; animation: none !important;` is applied to
   slide containers, every descendant (since `transition` is _not_ inherited),
   and any element whose inline `style` mentions both `transition` and
   `opacity`. Per the CSS cascade, `!important` in a stylesheet beats normal
   inline declarations. The `<style>` element is added/removed at runtime so
   the toggle can disable it without reloading the page.

2. **WAAPI layer** (`page-world.ts`).
   Declared as a `world: "MAIN"` content script so it can patch
   `Element.prototype.animate` before Notion calls it. Animations on slide
   subtrees collapse to `duration: 0` and immediately finish. It also calls
   `getAnimations({ subtree: true }).cancel()` whenever the slide subtree
   mutates. The patch checks an `enabled` flag every call, so toggling off
   restores pass-through behaviour without restoring the prototype.

3. **Inline-style scrubber** (`content.ts`).
   A narrow `MutationObserver` (filtered to `style`-attribute changes on
   `[data-slide-index]` elements) strips the inline `transition: ...` rule
   that Notion's React tree re-applies on each slide change. Belt-and-braces
   in case a future Notion build ships an inline `!important` transition.

### Disable smooth scroll

Notion uses `.notion-scroller` as its scroll container and calls native
`scrollTo` / `scrollBy` / `scrollIntoView` APIs (no third-party smooth-scroll
library). Two layers force every scroll to be instant:

1. **CSS layer** (`content.ts` injects a second `<style>`).
   `scroll-behavior: auto !important;` is applied to `html`, `body`, anything
   matching `[class*='notion-scroller']`, and any element with an
   inline `overflow*: auto` style. Catches scroll containers added later.

2. **JS layer** (`page-world.ts`).
   Wraps `Element.prototype.scrollTo`, `scrollBy`, `scrollIntoView`, and the
   matching `Window` methods. When called with an options object containing
   `behavior: 'smooth'`, the patch coerces it to `behavior: 'instant'`
   ([Chrome 102+](https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollIntoView#parameters)).
   Positional-argument forms (`scrollTo(x, y)`, `scrollIntoView(true)`) are
   left alone — they have no `behavior` argument and inherit the now-`auto`
   CSS instead.

Transform-based UI animations (sidebar slide-in, modal pop) are untouched
because they use `transform` / `width`, not the scroll APIs.

### Wiring

Popup writes to `chrome.storage.sync`. The content script subscribes via
`storage.onChanged` and re-applies state whenever either key changes. It then
forwards the full `{ reduceMotion, disableSmoothScroll }` state to the MAIN
world via a `CustomEvent` on `document`. CustomEvent is preferred over
`window.postMessage` for same-document MAIN ↔ isolated bridging because it
doesn't leak to the page's own `postMessage` listeners.

## Stack

- **Bun** — bundler + package manager
- **TypeScript native preview** (`tsgo`) — type checking
- **oxc** (`oxlint` + `oxfmt`) — linting + formatting
- **Manifest V3** with `world: "MAIN"` content scripts (Chrome 111+)
- **`chrome-types`** — official, MV3-only Chromium types
- **`happy-dom`** — DOM environment for `bun test`

## Develop

```bash
bun install            # install deps
bun run typecheck      # tsgo type check
bun run lint           # oxlint
bun run format         # oxfmt --check
bun run test           # bun test (32 tests, isolated happy-dom per test)
bun run dev            # rebuild on changes → dist/
bun run build          # production bundle → dist/
```

## Load the extension

1. `bun run build`
2. Open `chrome://extensions`
3. Toggle **Developer mode** (top-right)
4. Click **Load unpacked** and pick the `dist/` folder
5. Pin the extension icon and click it to open the popup
6. Both toggles default appropriately; flip what you want

## Project layout

```
.
├── public/
│   ├── manifest.json       # MV3 manifest, matches *.notion.so + *.notion.site
│   └── icons/              # 16/32/48/128 PNGs
├── src/
│   ├── shared.ts           # storage keys, defaults, event name, state shape
│   ├── content.ts          # isolated-world: storage + 2 <style> + scrubber
│   ├── page-world.ts       # MAIN-world: WAAPI + scroll API patches
│   ├── popup/
│   │   ├── popup.html      # two toggle rows
│   │   ├── popup.css       # light + dark mode
│   │   └── popup.ts
│   └── *.test.ts           # 32 tests covering both toggles end-to-end
├── build.ts                # bun build + static copy
├── tsconfig.json
├── .oxlintrc.json
├── .oxfmtrc.json
└── bunfig.toml             # test preload (per-test happy-dom isolation)
```

## Notes

- The manifest matches `*.notion.so` (workspaces) and `*.notion.site` (public
  sites). Custom domains pointed at Notion are not covered without
  `<all_urls>` permission, which would be over-broad for this use case.
- Notion's native presentation mode is a SPA overlay — there is no URL change
  when entering it, so the content scripts run on all Notion pages and are
  no-ops until a `[data-slide-index]` element (for motion) or a scroll API
  call (for scroll) appears.
- Storage uses `chrome.storage.sync` so toggle preferences travel with your
  Google account. Falls back to local behavior if Chrome Sync is off.

## License

MIT — see [LICENSE](./LICENSE).
