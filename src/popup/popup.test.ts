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

function installChromeStub(initial: { enabled?: boolean } = {}): ChromeStub {
  const value = initial.enabled === undefined ? {} : { notionReduceMotion: initial.enabled };
  const stub: ChromeStub = {
    runtime: { getManifest: () => ({ version: '0.3.0' }) },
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

function getToggle(): HTMLInputElement {
  return document.querySelector<HTMLInputElement>('#toggle')!;
}

function getStatus(): HTMLElement {
  return document.querySelector<HTMLElement>('#status')!;
}

test('renders enabled state from storage on init', async () => {
  installChromeStub({ enabled: true });
  loadPopup();
  await settle();

  expect(getToggle().checked).toBe(true);
  expect(getStatus().textContent).toBe('Slide transitions are suppressed');
});

test('renders disabled state from storage', async () => {
  installChromeStub({ enabled: false });
  loadPopup();
  await settle();

  expect(getToggle().checked).toBe(false);
  expect(getStatus().textContent).toBe('Notion default behavior (off)');
});

test('defaults to enabled when storage is empty', async () => {
  loadPopup();
  await settle();

  expect(getToggle().checked).toBe(true);
});

test('writes to chrome.storage.sync when toggled by user', async () => {
  installChromeStub({ enabled: true });
  loadPopup();
  await settle();

  const toggle = getToggle();
  toggle.checked = false;
  toggle.dispatchEvent(new Event('change'));

  expect(chromeStub.storage.sync.set).toHaveBeenCalledWith({ notionReduceMotion: false });
  expect(getStatus().textContent).toBe('Notion default behavior (off)');
});

test('reflects external storage changes', async () => {
  installChromeStub({ enabled: true });
  loadPopup();
  await settle();

  const listener = chromeStub.storage.onChanged._listener;
  listener?.(
    {
      notionReduceMotion: {
        newValue: false,
        oldValue: true,
      } as chrome.storage.StorageChange,
    },
    'sync',
  );

  expect(getToggle().checked).toBe(false);
  expect(getStatus().textContent).toBe('Notion default behavior (off)');
});

test('shows manifest version', async () => {
  loadPopup();
  await settle();
  const version = document.querySelector('#version');
  expect(version?.textContent).toBe('v0.3.0');
});
