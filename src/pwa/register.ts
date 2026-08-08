/**
 * Service worker registration.
 *
 * `registerType: 'autoUpdate'` with skipWaiting + clientsClaim: nobody is going
 * to talk a seven-year-old through "close all tabs to update". New version,
 * next cold launch, done.
 *
 * Note that the service worker only registers in a secure context. Over plain
 * HTTP on the LAN "Add to Home Screen" still works, but there is no SW and no
 * offline — which is exactly why the PWA behaviour is verified on the deployed
 * GitHub Pages build rather than the dev server.
 */
import { registerSW } from 'virtual:pwa-register';

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  if (!window.isSecureContext) return;

  try {
    registerSW({
      immediate: true,
      onRegisterError(error: unknown) {
        console.warn('[pwa] service worker registration failed', error);
      },
    });
  } catch (error) {
    console.warn('[pwa] service worker unavailable', error);
  }
}
