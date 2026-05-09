# Notion Presentation: Reduce Motion

A Chrome extension that removes the slide-change opacity transition in Notion's
presentation mode. The default 300ms fade becomes instant, giving presentations
a snappier, more deck-like feel.

## How it works

Notion's slide animation isn't driven by a single mechanism. The visible
inline `transition: opacity 0.3s` on `[data-slide-index]` covers the CSS path,
but Notion may _also_ drive the actual opacity tween through the Web
Animations API (`element.animate()`), which CSS cannot stop. So the extension
runs three layers of defence:

1. **`content.css` — kills CSS transitions and CSS animations.**
   `transition: none !important; animation: none !important;` is applied to
   slide containers, every descendant (since `transition` is _not_ inherited),
   and any element whose inline `style` mentions both `transition` and
   `opacity`. Per the CSS cascade, `!important` in a stylesheet beats normal
   inline declarations.

2. **`page-world.ts` — kills Web Animations API tweens.**
   Injected into the page's MAIN world (a content script's isolated world
   cannot patch native prototypes that page JS observes). It wraps
   `Element.prototype.animate` so any WAAPI animation on a slide subtree
   collapses to `duration: 0` and immediately finishes. It also calls
   `getAnimations({ subtree: true }).cancel()` on slide elements whenever the
   slide subtree mutates.

3. **`content.ts` — scrubs inline `transition` declarations.**
   A narrow MutationObserver (filtered to `style`-attribute changes on
   `[data-slide-index]` elements) strips the inline `transition: ...` rule
   that Notion's React tree re-applies on each slide change. Covers the case
   where a future Notion build ships an inline `!important` transition.

## Stack

- **Bun** — bundler + package manager
- **TypeScript native preview** (`tsgo`) — type checking
- **oxc** (`oxlint` + `oxfmt`) — linting + formatting
- **Manifest V3** — Chrome extension format
- **`chrome-types`** — official, MV3-only Chromium types

## Develop

```bash
bun install            # install deps
bun run typecheck      # tsgo type check
bun run lint           # oxlint
bun run format         # oxfmt --check
bun run test           # bun test (DOM tests via happy-dom)
bun run dev            # rebuild on changes → dist/
bun run build          # production bundle → dist/
```

## Load the extension

1. `bun run build`
2. Open `chrome://extensions`
3. Toggle **Developer mode** (top-right)
4. Click **Load unpacked** and pick the `dist/` folder
5. Open any Notion page, enter presentation mode (`⌘ + Option + P` on Mac,
   `Ctrl + Alt + P` on Windows/Linux), and flip slides — no more fade.

## Project layout

```
.
├── public/
│   ├── manifest.json       # MV3 manifest (matches *.notion.so + *.notion.site)
│   └── icons/              # 16/32/48/128 PNGs
├── src/
│   ├── content.ts          # isolated-world script: inject + scrub
│   ├── page-world.ts       # MAIN-world script: patch Element.prototype.animate
│   └── content.css         # !important transition + animation kill
├── build.ts                # bun build + static copy
├── tsconfig.json
├── .oxlintrc.json
└── .oxfmtrc.json
```

## Notes

- The manifest matches `*.notion.so` (workspaces) and `*.notion.site` (public
  sites). Custom domains pointed at Notion are not covered without
  `<all_urls>` permission, which would be over-broad for this use case.
- Notion's native presentation mode is a SPA overlay — there is no URL change
  when entering it, so the content script runs on all Notion pages and is a
  no-op until a `[data-slide-index]` element appears.
