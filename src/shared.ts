export const STORAGE_KEY = 'notionReduceMotion';
export const DEFAULT_ENABLED = true;
export const TOGGLE_EVENT = '__notion_reduce_motion_toggle__';
export const SLIDE_SELECTOR = '[data-slide-index]';

export interface ToggleEventDetail {
  enabled: boolean;
}
