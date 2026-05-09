import { beforeEach, expect, mock, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const POPUP_BUNDLE = join(import.meta.dir, '..', '..', 'dist', 'popup.js');
const POPUP_HTML = join(import.meta.dir, '..', '..', 'dist', 'popup.html');

interface ChromeStub {
  runtime: { getManifest: () => { version: string } };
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
  const html = readFileSync(POPUP_HTML, 'utf8');
  document.documentElement.innerHTML = html
    .replace(/<!doctype[^>]+>/i, '')
    .replace(/<\/?html[^>]*>/gi, '');
  installChromeStub();
});

function installChromeStub(
  initial: {
    reduceMotion?: boolean;
    disableSmoothScroll?: boolean;
  } = {},
): ChromeStub {
  const value: Record<string, boolean> = {};
  if (initial.reduceMotion !== undefined) value.nomotionReduceMotion = initial.reduceMotion;
  if (initial.disableSmoothScroll !== undefined) {
    value.nomotionDisableSmoothScroll = initial.disableSmoothScroll;
  }
  const stub: ChromeStub = {
    runtime: { getManifest: () => ({ version: '0.4.0' }) },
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

function loadPopup(): void {
  const code = readFileSync(POPUP_BUNDLE, 'utf8');
  new Function(code)();
}

async function settle(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
}

function el<T extends HTMLElement>(sel: string): T {
  return document.querySelector<T>(sel)!;
}

test('renders defaults: motion ON, scroll OFF', async () => {
  loadPopup();
  await settle();

  expect(el<HTMLInputElement>('#toggle-motion').checked).toBe(true);
  expect(el<HTMLInputElement>('#toggle-scroll').checked).toBe(false);
  expect(el('#status-motion').textContent).toBe('Slide transitions are suppressed');
  expect(el('#status-scroll').textContent).toBe('Notion default behavior (off)');
});

test('renders both toggles ON from storage', async () => {
  installChromeStub({ reduceMotion: true, disableSmoothScroll: true });
  loadPopup();
  await settle();

  expect(el<HTMLInputElement>('#toggle-motion').checked).toBe(true);
  expect(el<HTMLInputElement>('#toggle-scroll').checked).toBe(true);
  expect(el('#status-scroll').textContent).toBe('Scrolling jumps instantly');
});

test('renders both toggles OFF from storage', async () => {
  installChromeStub({ reduceMotion: false, disableSmoothScroll: false });
  loadPopup();
  await settle();

  expect(el<HTMLInputElement>('#toggle-motion').checked).toBe(false);
  expect(el<HTMLInputElement>('#toggle-scroll').checked).toBe(false);
});

test('toggling motion writes only that key to storage', async () => {
  loadPopup();
  await settle();

  const t = el<HTMLInputElement>('#toggle-motion');
  t.checked = false;
  t.dispatchEvent(new Event('change'));

  expect(chromeStub.storage.sync.set).toHaveBeenCalledWith({ nomotionReduceMotion: false });
  expect(el('#status-motion').textContent).toBe('Notion default behavior (off)');
});

test('toggling scroll writes only that key to storage', async () => {
  loadPopup();
  await settle();

  const t = el<HTMLInputElement>('#toggle-scroll');
  t.checked = true;
  t.dispatchEvent(new Event('change'));

  expect(chromeStub.storage.sync.set).toHaveBeenCalledWith({ nomotionDisableSmoothScroll: true });
  expect(el('#status-scroll').textContent).toBe('Scrolling jumps instantly');
});

test('reflects external storage change for either key', async () => {
  loadPopup();
  await settle();

  chromeStub.storage.onChanged._listener?.(
    {
      nomotionDisableSmoothScroll: { newValue: true } as chrome.storage.StorageChange,
    },
    'sync',
  );

  expect(el<HTMLInputElement>('#toggle-scroll').checked).toBe(true);
  expect(el('#status-scroll').textContent).toBe('Scrolling jumps instantly');
});

test('shows manifest version', async () => {
  loadPopup();
  await settle();
  expect(el('#version').textContent).toBe('v0.4.0');
});
