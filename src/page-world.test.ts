import { beforeEach, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PAGE_BUNDLE = join(import.meta.dir, '..', 'dist', 'page-world.js');

beforeEach(() => {
  document.documentElement.innerHTML = '<head></head><body></body>';
  delete (window as unknown as Record<string, unknown>).__notionReduceMotionInstalled;
});

function loadPageWorld(): void {
  const code = readFileSync(PAGE_BUNDLE, 'utf8');
  new Function(code)();
}

function makeSlide(): HTMLElement {
  const slide = document.createElement('div');
  slide.setAttribute('data-slide-index', '1');
  document.body.appendChild(slide);
  return slide;
}

type AnimateArg = KeyframeAnimationOptions | number | undefined;

function captureAnimateCalls(): {
  captured: AnimateArg[];
  restore: () => void;
} {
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

test('forces WAAPI animations on slide elements to zero duration', () => {
  const slide = makeSlide();
  const { captured, restore } = captureAnimateCalls();
  try {
    loadPageWorld();
    slide.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 50 });
    const opts = captured.at(-1) as KeyframeAnimationOptions;
    expect(opts.duration).toBe(0);
    expect(opts.delay).toBe(0);
  } finally {
    restore();
  }
});

test('forces zero duration when called with a numeric duration', () => {
  const slide = makeSlide();
  const { captured, restore } = captureAnimateCalls();
  try {
    loadPageWorld();
    slide.animate([{ opacity: 0 }], 500);
    const opts = captured.at(-1) as KeyframeAnimationOptions;
    expect(opts.duration).toBe(0);
  } finally {
    restore();
  }
});

test('does not modify animations on non-slide elements', () => {
  const other = document.createElement('div');
  document.body.appendChild(other);
  const { captured, restore } = captureAnimateCalls();
  try {
    loadPageWorld();
    other.animate([{ opacity: 0 }], { duration: 300 });
    const opts = captured.at(-1) as KeyframeAnimationOptions;
    expect(opts.duration).toBe(300);
  } finally {
    restore();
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

  loadPageWorld();

  expect(cancelled).toEqual(['a', 'b']);
});

test('cancels animations when slide style attribute mutates', async () => {
  const slide = makeSlide();
  const cancelled: number[] = [];
  let callIndex = 0;
  slide.getAnimations = () => {
    callIndex++;
    return [{ cancel: () => cancelled.push(callIndex) }] as unknown as Animation[];
  };

  loadPageWorld();
  cancelled.length = 0;

  slide.setAttribute('style', 'opacity: 0;');
  await new Promise((r) => setTimeout(r, 0));

  expect(cancelled.length).toBeGreaterThan(0);
});

test('does not double-install when loaded twice', () => {
  loadPageWorld();
  const first = Element.prototype.animate;
  loadPageWorld();
  expect(Element.prototype.animate).toBe(first);
});
