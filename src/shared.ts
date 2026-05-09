export const REDUCE_MOTION_KEY = 'notionReduceMotion';
export const DISABLE_SMOOTH_SCROLL_KEY = 'notionDisableSmoothScroll';

export const REDUCE_MOTION_DEFAULT = true;
export const DISABLE_SMOOTH_SCROLL_DEFAULT = false;

export const TOGGLE_EVENT = '__notion_reduce_motion_toggle__';
export const SLIDE_SELECTOR = '[data-slide-index]';

export interface ToggleState {
  reduceMotion: boolean;
  disableSmoothScroll: boolean;
}

export const DEFAULT_STATE: ToggleState = {
  reduceMotion: REDUCE_MOTION_DEFAULT,
  disableSmoothScroll: DISABLE_SMOOTH_SCROLL_DEFAULT,
};

export type ToggleEventDetail = ToggleState;
