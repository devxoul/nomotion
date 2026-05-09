/*
 * Runs in the page's MAIN world (injected by content.ts via a <script>
 * tag), where it can replace `Element.prototype.animate` before Notion
 * calls it. Content scripts live in an isolated world and cannot patch
 * native prototypes that page JS observes.
 *
 * Two responsibilities:
 *   1. Wrap `Element.prototype.animate` so Web Animations API calls on
 *      slide elements collapse to zero duration.
 *   2. Cancel any in-flight CSS / WAAPI animations on slide elements via
 *      `getAnimations({ subtree: true })` when the slide subtree mutates.
 */

(() => {
  const FLAG = '__notionReduceMotionInstalled';
  const win = window as unknown as Record<string, unknown>;
  if (win[FLAG]) return;
  win[FLAG] = true;

  const SLIDE_SELECTOR = '[data-slide-index]';

  function isSlideRelated(node: unknown): node is Element {
    return node instanceof Element && node.closest(SLIDE_SELECTOR) !== null;
  }

  type AnimateOptions = number | KeyframeAnimationOptions | undefined;

  function zeroTiming(options: AnimateOptions): KeyframeAnimationOptions {
    const base = typeof options === 'object' && options !== null ? options : {};
    return {
      ...base,
      duration: 0,
      delay: 0,
      endDelay: 0,
      iterations: 1,
    };
  }

  const originalAnimate = Element.prototype.animate;
  Element.prototype.animate = function patchedAnimate(
    this: Element,
    keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
    options?: AnimateOptions,
  ): Animation {
    if (!isSlideRelated(this)) {
      return originalAnimate.call(this, keyframes, options);
    }

    const animation = originalAnimate.call(this, keyframes, zeroTiming(options));
    try {
      animation.finish();
    } catch {
      try {
        animation.cancel();
      } catch {
        /* best effort */
      }
    }
    return animation;
  };

  function cancelSlideAnimations(): void {
    for (const slide of document.querySelectorAll<HTMLElement>(SLIDE_SELECTOR)) {
      const anims =
        typeof slide.getAnimations === 'function' ? slide.getAnimations({ subtree: true }) : [];
      for (const anim of anims) {
        try {
          anim.cancel();
        } catch {
          /* best effort */
        }
      }
    }
  }

  let scheduled = false;
  function scheduleCancel(): void {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      cancelSlideAnimations();
    });
  }

  function start(): void {
    cancelSlideAnimations();
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'attributes' && m.target instanceof Element && isSlideRelated(m.target)) {
          scheduleCancel();
          return;
        }
        if (m.type === 'childList') {
          for (const node of m.addedNodes) {
            if (
              node instanceof Element &&
              (node.matches(SLIDE_SELECTOR) || node.querySelector(SLIDE_SELECTOR))
            ) {
              scheduleCancel();
              return;
            }
          }
        }
      }
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'aria-hidden'],
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
