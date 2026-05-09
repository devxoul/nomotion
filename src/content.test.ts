import { beforeEach, expect, mock, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const BUNDLE = join(import.meta.dir, '..', 'dist', 'content.js');
const STYLE_ID = '__notion-reduce-motion-style__';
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

function installChromeStub(initial: { enabled?: boolean } = {}): ChromeStub {
  const value = initial.enabled === undefined ? {} : { notionReduceMotion: initial.enabled };
  const stub: ChromeStub = {
    storage: {
      sync: {
        get: mock((_key: string) => Promise.resolve(value)),
        set: mock((_obj: Record<string, unknown>) => Promise.resolve()),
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

function fireStorageChange(enabled: boolean | null): void {
  const listener = chromeStub.storage.onChanged._listener;
  if (!listener) throw new Error('no storage listener registered');
  listener(
    {
      notionReduceMotion: { newValue: enabled, oldValue: !enabled } as chrome.storage.StorageChange,
    },
    'sync',
  );
}

async function settle(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
}

test('defaults to enabled when storage is empty', async () => {
  loadBundle();
  await settle();

  expect(document.getElementById(STYLE_ID)).not.toBeNull();
});

test('defaults to enabled when storage throws', async () => {
  installChromeStub();
  chromeStub.storage.sync.get = mock(() => Promise.reject(new Error('boom')));

  loadBundle();
  await settle();

  expect(document.getElementById(STYLE_ID)).not.toBeNull();
});

test('does not inject style when stored value is false', async () => {
  installChromeStub({ enabled: false });
  loadBundle();
  await settle();

  expect(document.getElementById(STYLE_ID)).toBeNull();
});

test('injects a single <style> with !important transition rules', async () => {
  loadBundle();
  await settle();

  const style = document.getElementById(STYLE_ID);
  expect(style).not.toBeNull();
  expect(style?.tagName).toBe('STYLE');
  expect(style?.textContent).toContain('transition: none !important');
  expect(style?.textContent).toContain('animation: none !important');
});

test('strips inline transition from existing slides when enabled', async () => {
  const slide = makeSlide(1);
  document.body.appendChild(slide);
  loadBundle();
  await settle();

  expect(slide.getAttribute('style') ?? '').not.toContain('transition');
});

test('does not strip inline transition when disabled', async () => {
  installChromeStub({ enabled: false });
  const slide = makeSlide(1);
  document.body.appendChild(slide);
  loadBundle();
  await settle();

  expect(slide.getAttribute('style')).toContain('transition: opacity 0.3s');
});

test('dispatches toggle CustomEvent with current state on boot', async () => {
  const events: boolean[] = [];
  document.addEventListener(TOGGLE_EVENT, ((e: Event) => {
    events.push((e as CustomEvent<{ enabled: boolean }>).detail.enabled);
  }) as EventListener);

  loadBundle();
  await settle();

  expect(events).toEqual([true]);
});

test('dispatches toggle event with false when stored value is false', async () => {
  installChromeStub({ enabled: false });
  const events: boolean[] = [];
  document.addEventListener(TOGGLE_EVENT, ((e: Event) => {
    events.push((e as CustomEvent<{ enabled: boolean }>).detail.enabled);
  }) as EventListener);

  loadBundle();
  await settle();

  expect(events).toEqual([false]);
});

test('reacts to storage change: removes style and re-strips inline behavior', async () => {
  const slide = makeSlide(1);
  document.body.appendChild(slide);
  loadBundle();
  await settle();
  expect(document.getElementById(STYLE_ID)).not.toBeNull();

  fireStorageChange(false);
  await settle();
  expect(document.getElementById(STYLE_ID)).toBeNull();

  const reborn = makeSlide(2);
  document.body.appendChild(reborn);
  await settle();
  expect(reborn.getAttribute('style')).toContain('transition: opacity 0.3s');
});

test('reacts to storage change: re-enables style after being disabled', async () => {
  installChromeStub({ enabled: false });
  loadBundle();
  await settle();
  expect(document.getElementById(STYLE_ID)).toBeNull();

  fireStorageChange(true);
  await settle();
  expect(document.getElementById(STYLE_ID)).not.toBeNull();
});

test('storage change to null falls back to default (enabled)', async () => {
  installChromeStub({ enabled: false });
  loadBundle();
  await settle();

  fireStorageChange(null);
  await settle();
  expect(document.getElementById(STYLE_ID)).not.toBeNull();
});

test('ignores non-sync storage area changes', async () => {
  installChromeStub({ enabled: true });
  loadBundle();
  await settle();
  expect(document.getElementById(STYLE_ID)).not.toBeNull();

  const listener = chromeStub.storage.onChanged._listener;
  listener?.(
    {
      notionReduceMotion: { newValue: false } as chrome.storage.StorageChange,
    },
    'local',
  );
  await settle();

  expect(document.getElementById(STYLE_ID)).not.toBeNull();
});
