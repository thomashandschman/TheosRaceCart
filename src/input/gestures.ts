/**
 * iOS gesture suppression.
 *
 * Double-tap zoom, pinch zoom, rubber-band scroll and text selection are all
 * triggered by rapid multi-finger tapping — which is precisely how a
 * seven-year-old plays. `touch-action: none` in CSS handles scroll and zoom for
 * elements that have it, but the document-level gestures still need these.
 *
 * The `{ passive: false }` is load-bearing: document-level touch listeners
 * default to passive on iOS, and a passive listener CANNOT stop rubber-banding
 * or pull-to-refresh.
 */

export function installGestureGuards(): void {
  const kill = (e: Event) => {
    e.preventDefault();
  };

  document.addEventListener('touchstart', kill, { passive: false });
  document.addEventListener('touchmove', kill, { passive: false });
  document.addEventListener('dblclick', kill, { passive: false });
  document.addEventListener('contextmenu', kill);
  document.addEventListener('selectstart', kill);

  // Non-standard but real on Safari: blocks pinch zoom outright.
  for (const name of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(name, kill as EventListener, { passive: false });
  }
}
