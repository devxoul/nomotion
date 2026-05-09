import { afterAll, beforeAll, expect, test } from 'bun:test';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const BUNDLE = join(import.meta.dir, '..', 'dist', 'content.js');

beforeAll(() => {
  GlobalRegistrator.register();
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

function makeSlide(index: number, extraStyle = ''): HTMLElement {
  const slide = document.createElement('div');
  slide.setAttribute('aria-hidden', 'false');
  slide.setAttribute('data-slide-index', String(index));
  slide.setAttribute(
    'style',
    `width: 100%; opacity: 1; position: relative; transition: opacity 0.3s; will-change: opacity;${extraStyle}`,
  );
  return slide;
}

function loadBundle(): void {
  const code = readFileSync(BUNDLE, 'utf8');
  new Function(code)();
}

test('strips inline transition from existing [data-slide-index] on load', () => {
  document.body.innerHTML = '';
  const slide = makeSlide(68);
  document.body.appendChild(slide);
  expect(slide.getAttribute('style')).toContain('transition: opacity 0.3s');

  loadBundle();

  const style = slide.getAttribute('style') ?? '';
  expect(style).not.toContain('transition');
  expect(style).toContain('opacity: 1');
  expect(style).toContain('will-change: opacity');
});

test('strips inline transition when style is re-set on slide change', async () => {
  document.body.innerHTML = '';
  const slide = makeSlide(68);
  document.body.appendChild(slide);
  loadBundle();

  slide.setAttribute(
    'style',
    'width: 100%; opacity: 0; transition: opacity 0.3s; will-change: opacity;',
  );
  await new Promise((r) => setTimeout(r, 0));

  const style = slide.getAttribute('style') ?? '';
  expect(style).not.toContain('transition');
  expect(style).toContain('opacity: 0');
});

test('strips inline transition on dynamically inserted slide', async () => {
  document.body.innerHTML = '';
  loadBundle();

  const slide = makeSlide(69);
  document.body.appendChild(slide);
  await new Promise((r) => setTimeout(r, 0));

  expect(slide.getAttribute('style') ?? '').not.toContain('transition');
});

test('removes style attribute entirely when only transition was present', () => {
  document.body.innerHTML = '';
  const slide = document.createElement('div');
  slide.setAttribute('data-slide-index', '70');
  slide.setAttribute('style', 'transition: opacity 0.3s;');
  document.body.appendChild(slide);

  loadBundle();

  const style = slide.getAttribute('style');
  expect(style === null || style === '' || style === ';').toBe(true);
});

test('does not modify elements without [data-slide-index]', () => {
  document.body.innerHTML = '';
  const other = document.createElement('div');
  other.setAttribute('style', 'transition: opacity 0.3s;');
  document.body.appendChild(other);

  loadBundle();

  expect(other.getAttribute('style')).toContain('transition: opacity 0.3s');
});
