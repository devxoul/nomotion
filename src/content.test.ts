import { beforeEach, expect, mock, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const BUNDLE = join(import.meta.dir, '..', 'dist', 'content.js');
const MOTION_STYLE_ID = '__notion-reduce-motion-style__';
const SCROLL_STYLE_ID = '__notion-disable-smooth-scroll-style__';
const TOGGLE_EVENT = '__notion_reduce_motion_toggle__';

interface ChromeStub {
  storage: {
    sync: {
      get: ReturnType<typeof mock>;
      set: ReturnType<typeof mock>;
    };
    onChanged: {
      addListener: ReturnType<typeof mock>;
      _listener?: (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;
    };
  };
}

let chromeStub: ChromeStub;

beforeEach(() => {
  document.documentElement.innerHTML = '<head></head><body></body>';
  installChromeStub();
});

function installChromeStub(
  initial: {
    reduceMotion?: boolean;
    disableSmoothScroll?: boolean;
  } = {},
): ChromeStub {
  const value: Record<string, boolean> = {};
  if (initial.reduceMotion !== undefined) value.notionReduceMotion = initial.reduceMotion;
  if (initial.disableSmoothScroll !== undefined) {
    value.notionDisableSmoothScroll = initial.disableSmoothScroll;
  }
  const stub: ChromeStub = {
    storage: {
      sync: {
        get: mock(() => Promise.resolve(value)),
        set: mock(() => Promise.resolve()),
      },
      onChanged: {
        addListener: mock((cb: ChromeStub['storage']['onChanged']['_listener']) => {
          stub.storage.onChanged._listener = cb;
        }),
      },
    },
  };
  (globalThis as unknown as { chrome: unknown }).chrome = stub;
  chromeStub = stub;
  return stub;
}

function loadBundle(): void {
  const code = readFileSync(BUNDLE, 'utf8');
  new Function(code)();
}

function makeSlide(index: number, withTransition = true): HTMLElement {
  const slide = document.createElement('div');
  slide.setAttribute('data-slide-index', String(index));
  if (withTransition) {
    slide.setAttribute('style', 'opacity: 1; transition: opacity 0.3s;');
  }
  return slide;
}

function fireStorageChange(
  changes: Partial<Record<'notionReduceMotion' | 'notionDisableSmoothScroll', boolean | null>>,
): void {
  const listener = chromeStub.storage.onChanged._listener;
  if (!listener) throw new Error('no listener');
  const mapped = Object.fromEntries(
    Object.entries(changes).map(([k, v]) => [k, { newValue: v } as chrome.storage.StorageChange]),
  );
  listener(mapped, 'sync');
}

async function settle(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
}

function captureToggleEvents(): boolean[][] {
  const events: boolean[][] = [];
  document.addEventListener(TOGGLE_EVENT, ((e: Event) => {
    const detail = (e as CustomEvent<{ reduceMotion: boolean; disableSmoothScroll: boolean }>)
      .detail;
    events.push([detail.reduceMotion, detail.disableSmoothScroll]);
  }) as EventListener);
  return events;
}

test('default state on empty storage: motion ON, scroll OFF', async () => {
  loadBundle();
  await settle();

  expect(document.getElementById(MOTION_STYLE_ID)).not.toBeNull();
  expect(document.getElementById(SCROLL_STYLE_ID)).toBeNull();
});

test('falls back to defaults when storage throws', async () => {
  installChromeStub();
  chromeStub.storage.sync.get = mock(() => Promise.reject(new Error('boom')));
  loadBundle();
  await settle();

  expect(document.getElementById(MOTION_STYLE_ID)).not.toBeNull();
  expect(document.getElementById(SCROLL_STYLE_ID)).toBeNull();
});

test('respects motion=false from storage', async () => {
  installChromeStub({ reduceMotion: false });
  loadBundle();
  await settle();

  expect(document.getElementById(MOTION_STYLE_ID)).toBeNull();
});

test('respects scroll=true from storage', async () => {
  installChromeStub({ disableSmoothScroll: true });
  loadBundle();
  await settle();

  expect(document.getElementById(SCROLL_STYLE_ID)).not.toBeNull();
});

test('motion style contains transition + animation kill rules', async () => {
  loadBundle();
  await settle();

  const css = document.getElementById(MOTION_STYLE_ID)?.textContent ?? '';
  expect(css).toContain('transition: none !important');
  expect(css).toContain('animation: none !important');
});

test('scroll style contains scroll-behavior: auto and notion-scroller selector', async () => {
  installChromeStub({ disableSmoothScroll: true });
  loadBundle();
  await settle();

  const css = document.getElementById(SCROLL_STYLE_ID)?.textContent ?? '';
  expect(css).toContain('scroll-behavior: auto !important');
  expect(css).toContain('notion-scroller');
  expect(css).toContain('html');
  expect(css).toContain('body');
});

test('strips inline transition only when motion is enabled', async () => {
  installChromeStub({ reduceMotion: false });
  const slide = makeSlide(1);
  document.body.appendChild(slide);
  loadBundle();
  await settle();

  expect(slide.getAttribute('style')).toContain('transition: opacity 0.3s');
});

test('strips inline transition when motion enabled (default)', async () => {
  const slide = makeSlide(1);
  document.body.appendChild(slide);
  loadBundle();
  await settle();

  expect(slide.getAttribute('style') ?? '').not.toContain('transition');
});

test('boot dispatches CustomEvent with both flags reflecting storage', async () => {
  installChromeStub({ reduceMotion: false, disableSmoothScroll: true });
  const events = captureToggleEvents();

  loadBundle();
  await settle();

  expect(events).toEqual([[false, true]]);
});

test('storage change to scroll=true injects scroll style without touching motion', async () => {
  loadBundle();
  await settle();
  expect(document.getElementById(MOTION_STYLE_ID)).not.toBeNull();
  expect(document.getElementById(SCROLL_STYLE_ID)).toBeNull();

  fireStorageChange({ notionDisableSmoothScroll: true });
  await settle();

  expect(document.getElementById(MOTION_STYLE_ID)).not.toBeNull();
  expect(document.getElementById(SCROLL_STYLE_ID)).not.toBeNull();
});

test('storage change to motion=false removes motion style without touching scroll', async () => {
  installChromeStub({ disableSmoothScroll: true });
  loadBundle();
  await settle();
  expect(document.getElementById(MOTION_STYLE_ID)).not.toBeNull();
  expect(document.getElementById(SCROLL_STYLE_ID)).not.toBeNull();

  fireStorageChange({ notionReduceMotion: false });
  await settle();

  expect(document.getElementById(MOTION_STYLE_ID)).toBeNull();
  expect(document.getElementById(SCROLL_STYLE_ID)).not.toBeNull();
});

test('storage change to null falls back to defaults', async () => {
  installChromeStub({ reduceMotion: false, disableSmoothScroll: true });
  loadBundle();
  await settle();

  fireStorageChange({ notionReduceMotion: null, notionDisableSmoothScroll: null });
  await settle();

  expect(document.getElementById(MOTION_STYLE_ID)).not.toBeNull();
  expect(document.getElementById(SCROLL_STYLE_ID)).toBeNull();
});

test('storage change re-dispatches CustomEvent with updated state', async () => {
  installChromeStub({ reduceMotion: true, disableSmoothScroll: false });
  loadBundle();
  await settle();

  const events = captureToggleEvents();
  fireStorageChange({ notionDisableSmoothScroll: true });
  await settle();

  expect(events).toEqual([[true, true]]);
});

test('ignores non-sync area changes', async () => {
  loadBundle();
  await settle();
  const before = document.getElementById(MOTION_STYLE_ID);

  chromeStub.storage.onChanged._listener?.(
    {
      notionReduceMotion: { newValue: false } as chrome.storage.StorageChange,
    },
    'local',
  );
  await settle();

  expect(document.getElementById(MOTION_STYLE_ID)).toBe(before);
});
