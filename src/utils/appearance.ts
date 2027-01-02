import type { AppSettings } from './storage';

export function resolveTheme(theme: AppSettings['theme']): 'light' | 'dark' {
  if (theme !== 'system') return theme;
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/** Applies everything about the look that is not decided by a component. */
export function applyAppearance(settings: AppSettings, theme = resolveTheme(settings.theme)): void {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.dataset.textScale = settings.textScale;
  root.dataset.highContrastFocus = String(settings.highContrastFocus);
  root.dataset.contrast = settings.contrast;
  root.dataset.motion = settings.motion;
  root.dataset.effects = settings.effects;
  root.dataset.controlSize = settings.controlSize;
  root.dataset.density = settings.density;
  root.dataset.scanHighlight = settings.scanHighlight;
}
