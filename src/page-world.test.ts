import { beforeEach, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const BUNDLE = join(import.meta.dir, '..', 'dist', 'page-world.js');
const TOGGLE_EVENT = '__notion_reduce_motion_toggle__';

beforeEach(() => {
  document.documentElement.innerHTML = '<head></head><body></body>';
  delete (window as unknown as Record<string, unknown>).__notionReduceMotionInstalled;
});

function loadBundle(): void {
  const code = readFileSync(BUNDLE, 'utf8');
  new Function(code)();
}

function makeSlide(): HTMLElement {
  const slide = document.createElement('div');
  slide.setAttribute('data-slide-index', '1');
  document.body.appendChild(slide);
  return slide;
}

type AnimateArg = number | KeyframeAnimationOptions | undefined;

function captureAnimate(): { captured: AnimateArg[]; restore: () => void } {
  const original = Element.prototype.animate;
  const captured: AnimateArg[] = [];
  Element.prototype.animate = function mockAnimate(
    this: Element,
    _kf: Keyframe[] | PropertyIndexedKeyframes | null,
    options?: AnimateArg,
  ): Animation {
    captured.push(options);
    return { finish: () => {}, cancel: () => {} } as unknown as Animation;
  };
  return { captured, restore: () => (Element.prototype.animate = original) };
}

interface ScrollCapture<TArgs extends unknown[] = unknown[]> {
  captured: TArgs[];
  restore: () => void;
}

function captureMethod(proto: Record<string, unknown>, method: string): ScrollCapture {
  const original = proto[method] as ((...args: unknown[]) => unknown) | undefined;
  const captured: unknown[][] = [];
  proto[method] = function mock(this: unknown, ...args: unknown[]) {
    captured.push(args);
  };
  return {
    captured,
    restore: () => {
      if (original) proto[method] = original;
      else delete proto[method];
    },
  };
}

function dispatchToggle(reduceMotion: boolean, disableSmoothScroll: boolean): void {
  document.dispatchEvent(
    new CustomEvent(TOGGLE_EVENT, { detail: { reduceMotion, disableSmoothScroll } }),
  );
}

test('default state collapses WAAPI animations on slide elements', () => {
  const slide = makeSlide();
  const cap = captureAnimate();
  try {
    loadBundle();
    slide.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 50 });
    const opts = cap.captured.at(-1) as KeyframeAnimationOptions;
    expect(opts.duration).toBe(0);
    expect(opts.delay).toBe(0);
  } finally {
    cap.restore();
  }
});

test('reduceMotion=false passes WAAPI animations through unchanged', () => {
  const slide = makeSlide();
  const cap = captureAnimate();
  try {
    loadBundle();
    dispatchToggle(false, false);
    slide.animate([{ opacity: 0 }], { duration: 300 });
    const opts = cap.captured.at(-1) as KeyframeAnimationOptions;
    expect(opts.duration).toBe(300);
  } finally {
    cap.restore();
  }
});

test('non-slide animations are never modified', () => {
  const other = document.createElement('div');
  document.body.appendChild(other);
  const cap = captureAnimate();
  try {
    loadBundle();
    other.animate([{ opacity: 0 }], { duration: 300 });
    const opts = cap.captured.at(-1) as KeyframeAnimationOptions;
    expect(opts.duration).toBe(300);
  } finally {
    cap.restore();
  }
});

test('disableSmoothScroll=false leaves Element.scrollTo options untouched', () => {
  const cap = captureMethod(Element.prototype as unknown as Record<string, unknown>, 'scrollTo');
  try {
    loadBundle();
    const div = document.createElement('div');
    div.scrollTo({ top: 100, behavior: 'smooth' });
    const args = cap.captured.at(-1) as [ScrollToOptions];
    expect(args[0].behavior).toBe('smooth');
  } finally {
    cap.restore();
  }
});

test('disableSmoothScroll=true coerces Element.scrollTo behavior to instant', () => {
  const cap = captureMethod(Element.prototype as unknown as Record<string, unknown>, 'scrollTo');
  try {
    loadBundle();
    dispatchToggle(true, true);
    const div = document.createElement('div');
    div.scrollTo({ top: 100, behavior: 'smooth' });
    const args = cap.captured.at(-1) as [ScrollToOptions];
    expect(args[0].behavior).toBe('instant');
  } finally {
    cap.restore();
  }
});

test('disableSmoothScroll=true coerces Element.scrollBy behavior to instant', () => {
  const cap = captureMethod(Element.prototype as unknown as Record<string, unknown>, 'scrollBy');
  try {
    loadBundle();
    dispatchToggle(true, true);
    const div = document.createElement('div');
    div.scrollBy({ top: 50, behavior: 'smooth' });
    const args = cap.captured.at(-1) as [ScrollToOptions];
    expect(args[0].behavior).toBe('instant');
  } finally {
    cap.restore();
  }
});

test('disableSmoothScroll=true coerces scrollIntoView options behavior to instant', () => {
  const cap = captureMethod(
    Element.prototype as unknown as Record<string, unknown>,
    'scrollIntoView',
  );
  try {
    loadBundle();
    dispatchToggle(true, true);
    const div = document.createElement('div');
    div.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const args = cap.captured.at(-1) as [ScrollIntoViewOptions];
    expect(args[0].behavior).toBe('instant');
    expect(args[0].block).toBe('center');
  } finally {
    cap.restore();
  }
});

test('scrollIntoView with positional boolean is unchanged when disabled', () => {
  const cap = captureMethod(
    Element.prototype as unknown as Record<string, unknown>,
    'scrollIntoView',
  );
  try {
    loadBundle();
    dispatchToggle(true, true);
    const div = document.createElement('div');
    div.scrollIntoView(true);
    const args = cap.captured.at(-1);
    expect(args).toEqual([true]);
  } finally {
    cap.restore();
  }
});

test('positional scrollTo(x, y) is left untouched even when scroll is disabled', () => {
  const cap = captureMethod(Element.prototype as unknown as Record<string, unknown>, 'scrollTo');
  try {
    loadBundle();
    dispatchToggle(true, true);
    const div = document.createElement('div');
    div.scrollTo(0, 100);
    const args = cap.captured.at(-1);
    expect(args).toEqual([0, 100]);
  } finally {
    cap.restore();
  }
});

test('toggling scroll back off restores smooth-passthrough', () => {
  const cap = captureMethod(Element.prototype as unknown as Record<string, unknown>, 'scrollTo');
  try {
    loadBundle();
    dispatchToggle(true, true);
    dispatchToggle(true, false);
    const div = document.createElement('div');
    div.scrollTo({ top: 0, behavior: 'smooth' });
    const args = cap.captured.at(-1) as [ScrollToOptions];
    expect(args[0].behavior).toBe('smooth');
  } finally {
    cap.restore();
  }
});

test('does not double-install on repeat load', () => {
  loadBundle();
  const firstAnimate = Element.prototype.animate;
  const firstScrollTo = Element.prototype.scrollTo;
  loadBundle();
  expect(Element.prototype.animate).toBe(firstAnimate);
  expect(Element.prototype.scrollTo).toBe(firstScrollTo);
});
