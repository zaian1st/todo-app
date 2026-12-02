import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';

// SR-3: exact production CSP. `frame-ancestors` is ignored in <meta>, so it is
// sent only as an HTTP header by the host (see SR-9, owned by devops-mlops).
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "require-trusted-types-for 'script'",
].join('; ');

// Production build only: the Vite dev server injects <style> tags that
// `style-src 'self'` would block.
function injectCsp(): Plugin {
  return {
    name: 'inject-csp',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
          injectTo: 'head-prepend',
        },
      ];
    },
  };
}

export default defineConfig({
  plugins: [injectCsp()],
  // SR-18: localhost only. Never `host: true` / `--host`.
  server: { host: 'localhost' },
  preview: { host: 'localhost' },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0, // no data: URIs (img-src 'self')
    modulePreload: { polyfill: false },
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
  },
});
