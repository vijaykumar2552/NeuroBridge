import type { AppSettings } from './storage';

export function resolveTheme(theme: AppSettings['theme']): 'light' | 'dark' {
  if (theme !== 'system') return theme;
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/** Applies everything about the look that is not decided by a component. */
export function applyAppearance(settings: AppSettings): void {
  const root = document.documentElement;
  root.classList.toggle('dark', resolveTheme(settings.theme) === 'dark');
  root.dataset.textScale = settings.textScale;
  root.dataset.highContrastFocus = String(settings.highContrastFocus);
  root.dataset.contrast = settings.contrast;
  root.dataset.motion = settings.motion;
  root.dataset.controlSize = settings.controlSize;
  root.dataset.density = settings.density;
  root.dataset.scanHighlight = settings.scanHighlight;
}
