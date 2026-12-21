import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // 词典只使用默认导出，避免为上万个单词分别生成命名导出。
  json: { stringify: true },
  // 开发服务器把 JSON 作为 JS 模块返回，Node 测试使用的 JSON 导入属性应在这里移除。
  esbuild: { supported: { 'import-attributes': false, 'import-assertions': false } },
  // 线上部署在仓库子路径，单文件离线版使用 vite.desktop.config.ts。
  base: './',
  server: {
    host: '127.0.0.1',
    // Windows can exclusively lock archives in the temporary output folder.
    watch: { ignored: ['**/temp/**'] },
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/*.local', '**/eval/**', '**/temp/**'] },
  },
});
