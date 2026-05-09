import {
  DISABLE_SMOOTH_SCROLL_DEFAULT,
  DISABLE_SMOOTH_SCROLL_KEY,
  REDUCE_MOTION_DEFAULT,
  REDUCE_MOTION_KEY,
} from '../shared.ts';

interface Row {
  key: string;
  defaultValue: boolean;
  toggleId: string;
  statusId: string;
  on: string;
  off: string;
}

const ROWS: Row[] = [
  {
    key: REDUCE_MOTION_KEY,
    defaultValue: REDUCE_MOTION_DEFAULT,
    toggleId: 'toggle-motion',
    statusId: 'status-motion',
    on: 'Slide transitions are suppressed',
    off: 'Notion default behavior (off)',
  },
  {
    key: DISABLE_SMOOTH_SCROLL_KEY,
    defaultValue: DISABLE_SMOOTH_SCROLL_DEFAULT,
    toggleId: 'toggle-scroll',
    statusId: 'status-scroll',
    on: 'Scrolling jumps instantly',
    off: 'Notion default behavior (off)',
  },
];

const versionEl = requireEl<HTMLElement>('#version');

void init();

async function init(): Promise<void> {
  versionEl.textContent = `v${chrome.runtime.getManifest().version}`;
  const stored = await chrome.storage.sync.get(ROWS.map((r) => r.key));

  for (const row of ROWS) {
    const value = readBoolean(stored[row.key], row.defaultValue);
    bindRow(row, value);
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    for (const row of ROWS) {
      const change = changes[row.key];
      if (!change) continue;
      const next = readBoolean(change.newValue, row.defaultValue);
      const toggle = requireEl<HTMLInputElement>(`#${row.toggleId}`);
      if (next !== toggle.checked) {
        toggle.checked = next;
        renderStatus(row, next);
      }
    }
  });
}

function bindRow(row: Row, initial: boolean): void {
  const toggle = requireEl<HTMLInputElement>(`#${row.toggleId}`);
  toggle.checked = initial;
  renderStatus(row, initial);

  toggle.addEventListener('change', () => {
    void chrome.storage.sync.set({ [row.key]: toggle.checked });
    renderStatus(row, toggle.checked);
  });
}

function renderStatus(row: Row, enabled: boolean): void {
  const status = requireEl<HTMLElement>(`#${row.statusId}`);
  status.textContent = enabled ? row.on : row.off;
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function requireEl<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Missing element: ${selector}`);
  return el;
}
