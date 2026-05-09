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
  return {
    captured,
    restore: () => {
      Element.prototype.animate = original;
    },
  };
}

function dispatchToggle(enabled: boolean): void {
  document.dispatchEvent(new CustomEvent(TOGGLE_EVENT, { detail: { enabled } }));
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

test('disabled toggle passes WAAPI animations through unchanged', () => {
  const slide = makeSlide();
  const cap = captureAnimate();
  try {
    loadBundle();
    dispatchToggle(false);
    slide.animate([{ opacity: 0 }], { duration: 300, delay: 50 });
    const opts = cap.captured.at(-1) as KeyframeAnimationOptions;
    expect(opts.duration).toBe(300);
    expect(opts.delay).toBe(50);
  } finally {
    cap.restore();
  }
});

test('re-enabling toggle resumes WAAPI suppression', () => {
  const slide = makeSlide();
  const cap = captureAnimate();
  try {
    loadBundle();
    dispatchToggle(false);
    dispatchToggle(true);

    slide.animate([{ opacity: 0 }], { duration: 200 });
    const opts = cap.captured.at(-1) as KeyframeAnimationOptions;
    expect(opts.duration).toBe(0);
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

test('numeric duration is also collapsed to zero on slides', () => {
  const slide = makeSlide();
  const cap = captureAnimate();
  try {
    loadBundle();
    slide.animate([{ opacity: 0 }], 500);
    const opts = cap.captured.at(-1) as KeyframeAnimationOptions;
    expect(opts.duration).toBe(0);
  } finally {
    cap.restore();
  }
});

test('cancels in-flight animations on slides on load', () => {
  const slide = makeSlide();
  const cancelled: string[] = [];
  slide.getAnimations = () =>
    [
      { cancel: () => cancelled.push('a') },
      { cancel: () => cancelled.push('b') },
    ] as unknown as Animation[];

  loadBundle();

  expect(cancelled).toEqual(['a', 'b']);
});

test('does not double-install on repeat load', () => {
  loadBundle();
  const first = Element.prototype.animate;
  loadBundle();
  expect(Element.prototype.animate).toBe(first);
});
