/**
 * iOS platform quirks that have to be handled up front rather than retrofitted.
 */

export function isIOS(): boolean {
  const ua = navigator.userAgent;
  // iPadOS 13+ reports as Macintosh; the touch-point count gives it away.
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

/**
 * True when launched from the home screen. iOS has NO Fullscreen API — real
 * fullscreen exists only in this mode, via the manifest plus the
 * apple-mobile-web-app-capable meta tag.
 */
export function isStandalone(): boolean {
  const legacy = (navigator as Navigator & { standalone?: boolean }).standalone;
  return legacy === true || window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches;
}

export function isPortrait(): boolean {
  const vv = window.visualViewport;
  const w = vv?.width ?? window.innerWidth;
  const h = vv?.height ?? window.innerHeight;
  return h > w;
}

/**
 * Notifies on portrait/landscape changes. iOS cannot lock orientation
 * (`screen.orientation.lock()` is unsupported and the manifest `orientation`
 * field is ignored), so this callback IS the mechanism — it pauses the race and
 * shows the rotate hint rather than hard-blocking.
 */
export function watchOrientation(cb: (portrait: boolean) => void): () => void {
  let last = isPortrait();
  let timer = 0;

  const check = () => {
    const now = isPortrait();
    if (now !== last) {
      last = now;
      cb(now);
    }
  };

  // Debounced: iOS reports stale dimensions for a frame or two after rotating.
  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(check, 160);
  };

  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);
  window.visualViewport?.addEventListener('resize', schedule);

  cb(last);

  return () => {
    window.clearTimeout(timer);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('orientationchange', schedule);
    window.visualViewport?.removeEventListener('resize', schedule);
  };
}
