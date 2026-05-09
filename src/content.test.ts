import { beforeEach, expect, mock, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const CONTENT_BUNDLE = join(import.meta.dir, '..', 'dist', 'content.js');

beforeEach(() => {
  document.documentElement.innerHTML = '<head></head><body></body>';
  installChromeStub();
});

function installChromeStub(getURL?: (path: string) => string): void {
  (globalThis as unknown as { chrome: unknown }).chrome = {
    runtime: {
      getURL: getURL ?? ((path: string) => `chrome-extension://test/${path}`),
    },
  };
}

function makeSlide(index: number): HTMLElement {
  const slide = document.createElement('div');
  slide.setAttribute('aria-hidden', 'false');
  slide.setAttribute('data-slide-index', String(index));
  slide.setAttribute(
    'style',
    'width: 100%; opacity: 1; position: relative; transition: opacity 0.3s; will-change: opacity;',
  );
  return slide;
}

function loadBundle(): void {
  const code = readFileSync(CONTENT_BUNDLE, 'utf8');
  new Function(code)();
}

test('strips inline transition from existing slides on load', () => {
  const slide = makeSlide(68);
  document.body.appendChild(slide);

  loadBundle();

  const style = slide.getAttribute('style') ?? '';
  expect(style).not.toContain('transition');
  expect(style).toContain('opacity: 1');
});

test('strips transition again when Notion re-applies inline style', async () => {
  const slide = makeSlide(68);
  document.body.appendChild(slide);
  loadBundle();

  slide.setAttribute('style', 'opacity: 0; transition: opacity 0.3s;');
  await new Promise((r) => setTimeout(r, 0));

  const style = slide.getAttribute('style') ?? '';
  expect(style).not.toContain('transition');
  expect(style).toContain('opacity: 0');
});

test('strips transition on dynamically inserted slides', async () => {
  loadBundle();

  const slide = makeSlide(69);
  document.body.appendChild(slide);
  await new Promise((r) => setTimeout(r, 0));

  expect(slide.getAttribute('style') ?? '').not.toContain('transition');
});

test('removes style attribute when transition was the only declaration', () => {
  const slide = document.createElement('div');
  slide.setAttribute('data-slide-index', '70');
  slide.setAttribute('style', 'transition: opacity 0.3s;');
  document.body.appendChild(slide);

  loadBundle();

  const style = slide.getAttribute('style');
  expect(style === null || style === '' || style === ';').toBe(true);
});

test('does not modify elements without [data-slide-index]', () => {
  const other = document.createElement('div');
  other.setAttribute('style', 'transition: opacity 0.3s;');
  document.body.appendChild(other);

  loadBundle();

  expect(other.getAttribute('style')).toContain('transition: opacity 0.3s');
});

test('injects page-world script with chrome.runtime.getURL', () => {
  const appended: HTMLScriptElement[] = [];
  const origAppend = HTMLHeadElement.prototype.appendChild;
  HTMLHeadElement.prototype.appendChild = function tracked<T extends Node>(node: T): T {
    if (node instanceof HTMLScriptElement) appended.push(node);
    return origAppend.call(this, node) as T;
  };

  const getURL = mock((path: string) => `chrome-extension://test/${path}`);
  installChromeStub(getURL);

  try {
    loadBundle();
  } finally {
    HTMLHeadElement.prototype.appendChild = origAppend;
  }

  expect(getURL).toHaveBeenCalledWith('page-world.js');
  expect(appended.length).toBe(1);
  expect(appended[0]?.getAttribute('src')).toBe('chrome-extension://test/page-world.js');
  expect(appended[0]?.async).toBe(false);
});
