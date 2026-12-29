/**
 * Each theme's page background, for the browser's own bars (theme-color) and the web manifest,
 * which can't read CSS. Keep in step with --bg-primary in app/theme-variables.scss.
 */
export const themeColors = { dark: '#050608', light: '#eceef2' } as const;

/** The meta tag ThemeScript adds, ahead of the two that follow the OS setting */
export const themeColorId = 'theme-color';
