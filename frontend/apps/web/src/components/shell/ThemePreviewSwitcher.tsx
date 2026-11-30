import { useEffect, useState } from 'react';
import {
  THEME_PREVIEWS,
  applyThemePreview,
  readThemePreviewId,
  type ThemePreviewId,
} from '@/lib/themePreview';

/** Temporary FYP color preview — remove after you pick a theme. */
export function ThemePreviewSwitcher() {
  const [id, setId] = useState<ThemePreviewId>('current');

  useEffect(() => {
    const initial = readThemePreviewId();
    setId(initial);
    applyThemePreview(initial);
  }, []);

  return (
    <label className="flex items-center gap-1.5 text-xs text-text-2">
      <span className="hidden sm:inline label-caps">Theme</span>
      <select
        className="h-9 max-w-[15rem] rounded-btn border border-border bg-surface px-2 font-sans text-xs text-text"
        value={id}
        aria-label="Preview color theme"
        onChange={(e) => {
          const next = e.target.value as ThemePreviewId;
          setId(next);
          applyThemePreview(next);
        }}
      >
        {THEME_PREVIEWS.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
    </label>
  );
}
