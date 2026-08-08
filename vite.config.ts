import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** GitHub Pages serves this repo from a sub-path; dev serves from the root. */
const PAGES_BASE = '/TheosRaceCart/';

export default defineConfig(({ command }) => {
  const base = command === 'build' ? PAGES_BASE : '/';

  return {
    base,

    server: { host: '0.0.0.0', port: 5173, strictPort: true },

    build: {
      // Explicit, not Vite's moving default: iOS 16 is our floor.
      target: ['es2022', 'safari16'],
      sourcemap: true,
      assetsInlineLimit: 4096,
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          // three never changes, game code changes hourly — so give it its own
          // long-cached chunk.
          manualChunks(id: string) {
            return id.includes('node_modules/three') ? 'three' : undefined;
          },
        },
      },
    },

    esbuild: { legalComments: 'none' },

    plugins: [
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: null, // we register manually in src/pwa/register.ts
        includeAssets: ['icons/*.png', 'icons/icon.svg'],
        // We ship public/manifest.webmanifest by hand so the relative "./" paths
        // survive the sub-path deploy without templating.
        manifest: false,
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
          // Workbox silently DROPS files over its 2 MiB default from the
          // precache. The three.js chunk is over it, and the app then looks
          // fine online and is broken offline, with no error anywhere.
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          // tuning.json must stay network-first so a committed tuning change
          // reaches installed apps without a service-worker cycle.
          globIgnores: ['**/tuning.json'],
          runtimeCaching: [
            {
              urlPattern: /tuning\.json(\?.*)?$/,
              handler: 'NetworkFirst',
              options: { cacheName: 'tuning', networkTimeoutSeconds: 3 },
            },
          ],
          navigateFallback: `${base}index.html`,
          navigateFallbackDenylist: [/\/icons\//],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
        },
        // Never run a service worker in dev: it caches half-broken builds and
        // you end up debugging a ghost. PWA behaviour is verified on Pages.
        devOptions: { enabled: false },
      }),
    ],
  };
});
