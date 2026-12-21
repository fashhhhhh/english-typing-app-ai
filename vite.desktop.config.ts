import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * 桌面端单文件构建：
 * 把所有 JS/CSS 内联进一个 index.html，避免 file:// 协议下
 * ES module 脚本被跨域策略拦截导致白屏，双击即可离线使用。
 */
export default defineConfig({
  publicDir: false,
  plugins: [react(), {
    name: 'offline-icon',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const icon = readFileSync(new URL('./public/icon-192.png', import.meta.url)).toString('base64');
        return html.replace('./icon-192.png', 'data:image/png;base64,' + icon);
      },
    },
  }, viteSingleFile()],
  json: { stringify: true },
  base: './',
  build: {
    outDir: 'dist-desktop',
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 8000,
    rollupOptions: {
      output: { inlineDynamicImports: true },
    },
  },
});
