# Notion Presentation: Reduce Motion

A Chrome extension that removes the slide-change opacity animation in Notion's
presentation mode. The default 300ms fade becomes instant, giving presentations
a snappier, deck-like feel. Toggle it on or off from the toolbar.

## Toggle UI

Click the extension icon in the Chrome toolbar to open the popup. Flip the
switch to turn the suppression on or off; the change applies immediately to
every open Notion tab and is synced across signed-in browsers via
`chrome.storage.sync`. Default state is **on**.

## How it works

Notion's slide animation isn't driven by a single mechanism. The visible
inline `transition: opacity 0.3s` on `[data-slide-index]` covers the CSS path,
but Notion may _also_ drive the actual opacity tween through the Web
Animations API (`element.animate()`), which CSS cannot stop. So the extension
runs three layers of defence, all gated by the toolbar toggle:

1. **CSS layer (`content.ts` injects a `<style>`).**
   `transition: none !important; animation: none !important;` is applied to
   slide containers, every descendant (since `transition` is _not_ inherited),
   and any element whose inline `style` mentions both `transition` and
   `opacity`. Per the CSS cascade, `!important` in a stylesheet beats normal
   inline declarations. The `<style>` element is added/removed at runtime so
   the toggle can disable it without reloading the page.

2. **WAAPI layer (`page-world.ts`).**
   Declared as a `world: "MAIN"` content script (Chrome 111+) so it can patch
   `Element.prototype.animate` before Notion calls it. Animations on slide
   subtrees collapse to `duration: 0` and immediately finish. It also calls
   `getAnimations({ subtree: true }).cancel()` on slide elements whenever the
   slide subtree mutates. The patch checks an `enabled` flag every call, so
   toggling off makes future calls pass through unchanged.

3. **Inline-style scrubber (`content.ts`).**
   A narrow `MutationObserver` (filtered to `style`-attribute changes on
   `[data-slide-index]` elements) strips the inline `transition: ...` rule
   that Notion's React tree re-applies on each slide change. Covers the case
   where a future Notion build ships an inline `!important` transition.

The popup writes to `chrome.storage.sync`; both the content script and the
MAIN-world script react via `storage.onChanged` and a same-document
`CustomEvent`, respectively.

## Stack

- **Bun** — bundler + package manager
- **TypeScript native preview** (`tsgo`) — type checking
- **oxc** (`oxlint` + `oxfmt`) — linting + formatting
- **Manifest V3** — Chrome extension format with `world: "MAIN"` content scripts
- **`chrome-types`** — official, MV3-only Chromium types
- **`happy-dom`** — DOM environment for `bun test`

## Develop

```bash
bun install            # install deps
bun run typecheck      # tsgo type check
bun run lint           # oxlint
bun run format         # oxfmt --check
bun run test           # bun test (25 tests, isolated happy-dom per test)
bun run dev            # rebuild on changes → dist/
bun run build          # production bundle → dist/
```

## Load the extension

1. `bun run build`
2. Open `chrome://extensions`
3. Toggle **Developer mode** (top-right)
4. Click **Load unpacked** and pick the `dist/` folder
5. Pin the extension icon and click it to open the popup
6. Open any Notion page, enter presentation mode (`⌘ + Option + P` on Mac,
   `Ctrl + Alt + P` on Windows/Linux), and flip slides — no more fade

## Project layout

```
.
├── public/
│   ├── manifest.json       # MV3 manifest, matches *.notion.so + *.notion.site
│   └── icons/              # 16/32/48/128 PNGs
├── src/
│   ├── shared.ts           # storage key, default, event name
│   ├── content.ts          # isolated-world: storage + <style> + scrubber
│   ├── page-world.ts       # MAIN-world: WAAPI patch (toggleable)
│   ├── popup/
│   │   ├── popup.html
│   │   ├── popup.css       # light + dark mode
│   │   └── popup.ts
│   └── *.test.ts           # 25 tests covering all of the above
├── build.ts                # bun build + static copy
├── tsconfig.json
├── .oxlintrc.json
├── .oxfmtrc.json
└── bunfig.toml             # test preload (per-test happy-dom)
```

## Notes

- The manifest matches `*.notion.so` (workspaces) and `*.notion.site` (public
  sites). Custom domains pointed at Notion are not covered without
  `<all_urls>` permission, which would be over-broad for this use case.
- Notion's native presentation mode is a SPA overlay — there is no URL change
  when entering it, so the content script runs on all Notion pages and is a
  no-op until a `[data-slide-index]` element appears.
- Storage uses `chrome.storage.sync` so the toggle preference travels with
  your Google account. Falls back to local behavior if Chrome Sync is off.
