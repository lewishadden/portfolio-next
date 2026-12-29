import { barePath } from 'components/SiteOnly/barePath';
import { bootMemory, bootMemoryKey } from 'components/World/bootMemory';
import { stationKeys } from 'components/World/routes';
import { themeColorId, themeColors } from 'utils/themeColors';

/** Without the app, when what waits for an entrance shows anyway (ms after the page starts) */
const pageFailsafe = 4_000;
/** When the 3D world's progress mark goes without the app, which isn't coming */
const markGiveUp = 25_000;

/** Every page's own station, /for being home's; any other address is the 404's (stationForPath) */
const pageStations = stationKeys.filter((key) => key !== 'lost' && key !== 'home');

/**
 * Page copy is served at full strength (components/Motion/Reveal). A few
 * things still render an entrance's starting state into the server HTML
 * (Framer's `initial`: opacity 0, offset, blurred) and play once the app has
 * hydrated. These are the ones still waiting: `opacity:0` as React wrote it,
 * or `opacity: 0…` as Framer writes it mid-entrance.
 */
const waiting = (forms: string) => `:is(#main-content, .footer) :is(${forms})`;
const asServed = `[style*='opacity:0;'], [style$='opacity:0']`;
const shown = 'opacity: 1 !important; transform: none !important; filter: none !important;';

// Without JavaScript: shown from the start
const noScriptCss = `<style>${waiting(asServed)} { ${shown} }</style>`;
// The app never started (ThemeScript's failsafe below): shown, and kept shown
// if it starts late, until the first page change
const failsafeCss = `html[data-failsafe] ${waiting(`${asServed}, [style*='opacity: 0']`)} { ${shown} }
@media (prefers-reduced-motion: no-preference) {
  html[data-failsafe] ${waiting(asServed)} {
    transition: opacity 0.6s ease, transform 0.6s ease, filter 0.6s ease !important;
  }
}`;

/**
 * Runs in <head> before first paint: the theme (and the browser bars'
 * colour), the page's station (whose colours it wears, theme-variables.scss),
 * a saved "3D off" and the 3D world's progress mark, so none of them flash in
 * after the page. Also the failsafes for a page whose app never starts (a
 * script that 404s after a deploy, a blocker, an old browser), so nothing
 * stays hidden and no mark sits there promising a world that isn't coming.
 */
export function ThemeScript() {
  const themeScript = `
    (function() {
      var root = document.documentElement;
      var segment = location.pathname.split('/')[1];
      root.setAttribute('data-station', !segment || segment === 'for' ? 'home'
        : ${JSON.stringify(pageStations)}.indexOf(segment) < 0 ? 'lost' : segment);
      try {
        var theme = localStorage.getItem('theme') ||
          (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
        // Runs in <head>: <body> does not exist yet, so the theme lives on <html>
        root.setAttribute('data-theme', theme);
        // The browser's bars take the first theme-color that applies: ours goes ahead of
        // the pair in the served HTML, which follow the OS setting. ThemeContext updates it
        var themeColor = document.createElement('meta');
        themeColor.name = 'theme-color';
        themeColor.id = '${themeColorId}';
        themeColor.content = theme === 'light' ? '${themeColors.light}' : '${themeColors.dark}';
        document.head.prepend(themeColor);
        // Visitor switched the 3D world off: show the 2D renders from first paint
        var worldOff = localStorage.getItem('world') === 'off';
        if (worldOff) {
          root.setAttribute('data-world', 'off');
        }
        // The 3D world will load: show its progress (components/BootScreen) until it is
        // ready. Not for crawlers, Save-Data or browsers without WebGL, on the phone's
        // flight stick (which has no world), nor when it loaded within the last
        // ${bootMemory / 60000} minutes (it's all cached)
        var saveData = navigator.connection && navigator.connection.saveData;
        var loadedAt = Number(localStorage.getItem('${bootMemoryKey}')) || 0;
        var recent = Date.now() - loadedAt < ${bootMemory};
        if (!worldOff && !saveData && !recent && location.pathname !== '${barePath}' &&
            typeof WebGLRenderingContext !== 'undefined' &&
            !/bot|crawl|spider|slurp/i.test(navigator.userAgent)) {
          root.setAttribute('data-boot', 'loading');
        }
      } catch (e) {}

      // Failsafes, until the app starts (ClientProviders sets html[data-hydrated]):
      // what waits for an entrance shows after a few seconds (html[data-failsafe]),
      // and the world's progress mark goes
      var running = function() { return root.hasAttribute('data-hydrated'); };
      setTimeout(function() {
        if (!running()) root.setAttribute('data-failsafe', '');
      }, ${pageFailsafe});
      setTimeout(function() {
        if (!running()) root.removeAttribute('data-boot');
      }, ${markGiveUp});

      requestAnimationFrame(function() {
        requestAnimationFrame(function() {
          document.body.classList.add('theme-ready');
        });
      });
    })();
  `;

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: themeScript }} suppressHydrationWarning />
      <style dangerouslySetInnerHTML={{ __html: failsafeCss }} />
      <noscript dangerouslySetInnerHTML={{ __html: noScriptCss }} />
    </>
  );
}
