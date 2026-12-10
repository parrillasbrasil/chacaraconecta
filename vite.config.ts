import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ command, mode }) => {
  // Fallback local do AI Studio somente em servidor de desenvolvimento (`vite serve`).
  // Em `vite build` (produção/Coolify), o bundle recebe `null` e ZERO bytes do projeto anterior.
  let devFirebaseFallback: Record<string, string> | null = null;
  if (command === 'serve' && mode !== 'production') {
    const localCfgPath = path.resolve(currentDir, 'firebase-applet-config.json');
    if (fs.existsSync(localCfgPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(localCfgPath, 'utf-8')) as Record<
          string,
          unknown
        >;
        devFirebaseFallback = {
          apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
          authDomain: typeof parsed.authDomain === 'string' ? parsed.authDomain : '',
          projectId: typeof parsed.projectId === 'string' ? parsed.projectId : '',
          storageBucket: typeof parsed.storageBucket === 'string' ? parsed.storageBucket : '',
          messagingSenderId:
            typeof parsed.messagingSenderId === 'string' ? parsed.messagingSenderId : '',
          appId: typeof parsed.appId === 'string' ? parsed.appId : '',
          measurementId: typeof parsed.measurementId === 'string' ? parsed.measurementId : '',
          firestoreDatabaseId:
            typeof parsed.firestoreDatabaseId === 'string'
              ? parsed.firestoreDatabaseId
              : '(default)',
        };
      } catch {
        devFirebaseFallback = null;
      }
    }
  }

  return {
    define: {
      __DEV_FIREBASE_FALLBACK__: JSON.stringify(devFirebaseFallback),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'favicon-48.png',
          'brand/logo-simbolo.png',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'sw-push.js',
        ],
        manifest: {
          id: '/',
          lang: 'pt-BR',
          name: 'Chácara Conecta',
          short_name: 'Chácara Conecta',
          description:
            'Conectando pessoas. Fortalecendo nossa comunidade. Plataforma digital desenvolvida pela MODTRAX.',
          theme_color: '#0B3B5A',
          background_color: '#F1F6F6',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          categories: ['lifestyle', 'social', 'entertainment'],
          icons: [
            {
              src: '/pwa-192x192.png?v=2',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png?v=2',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png?v=2',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Chácara Pass',
              short_name: 'Pass',
              description: 'Abrir passaporte digital e carimbos 2027',
              url: '/?tab=pass',
              icons: [{src: '/pwa-192x192.png?v=2', sizes: '192x192', type: 'image/png'}],
            },
            {
              name: 'Guia Comercial',
              short_name: 'Guia',
              description: 'Comércios e serviços úteis próximos ao bairro',
              url: '/?tab=guide',
              icons: [{src: '/pwa-192x192.png?v=2', sizes: '192x192', type: 'image/png'}],
            },
            {
              name: 'Mural de Memórias',
              short_name: 'Memórias',
              description: 'Álbuns e fotos oficiais dos eventos do Chácara',
              url: '/?tab=memories',
              icons: [{src: '/pwa-192x192.png?v=2', sizes: '192x192', type: 'image/png'}],
            },
            {
              name: 'Patrocinadores',
              short_name: 'Marcas',
              description: 'Conhecer Nossos Patrocinadores da temporada 2027',
              url: '/?tab=sponsors',
              icons: [{src: '/pwa-192x192.png?v=2', sizes: '192x192', type: 'image/png'}],
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff,woff2}'],
          importScripts: ['/sw-push.js'],
          navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'chacara-google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'chacara-gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/src\/assets\/.*\.(?:png|jpg|jpeg|webp|svg)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'chacara-local-media-cache',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/.*\.(?:png|jpg|jpeg|webp|gif)(?:\?.*)?$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'chacara-remote-images-cache',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 14,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(currentDir, 'dist');
          const srcAssets = path.resolve(currentDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      target: 'es2022',
      cssCodeSplit: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('firebase')) return 'vendor-firebase';
            if (id.includes('react-router') || id.includes('react-dom') || id.includes('/react/')) {
              return 'vendor-react';
            }
            if (id.includes('lucide-react') || id.includes('motion')) return 'vendor-ui';
            if (id.includes('qrcode') || id.includes('jsqr')) return 'vendor-qr';
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(currentDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
