import { DEFAULT_ENABLED, STORAGE_KEY } from '../shared.ts';

const toggle = requireEl<HTMLInputElement>('#toggle');
const status = requireEl<HTMLElement>('#status');
const version = requireEl<HTMLElement>('#version');

void init();

async function init(): Promise<void> {
  version.textContent = `v${chrome.runtime.getManifest().version}`;
  const enabled = await readEnabled();
  render(enabled);

  toggle.addEventListener('change', () => {
    void chrome.storage.sync.set({ [STORAGE_KEY]: toggle.checked });
    render(toggle.checked);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    const change = changes[STORAGE_KEY];
    if (!change) return;
    const next = typeof change.newValue === 'boolean' ? change.newValue : DEFAULT_ENABLED;
    if (next !== toggle.checked) render(next);
  });
}

async function readEnabled(): Promise<boolean> {
  const result = await chrome.storage.sync.get(STORAGE_KEY);
  const value = result[STORAGE_KEY];
  return typeof value === 'boolean' ? value : DEFAULT_ENABLED;
}

function render(enabled: boolean): void {
  toggle.checked = enabled;
  status.textContent = enabled
    ? 'Slide transitions are suppressed'
    : 'Notion default behavior (off)';
}

function requireEl<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Missing element: ${selector}`);
  return el;
}
