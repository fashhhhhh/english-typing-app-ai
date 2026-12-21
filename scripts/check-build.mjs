import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { preview } from 'vite';
import assert from 'node:assert/strict';

const offline = readFileSync('dist-desktop/index.html', 'utf8');
assert.deepEqual(readdirSync('dist-desktop'), ['index.html']);
assert.doesNotMatch(offline, /<(?:script|link)\b[^>]*(?:src|href)="(?!data:)/i);
const web = readdirSync('dist', { recursive: true })
  .filter((f) => /\.(js|html|css)$/.test(f))
  .map((f) => readFileSync(resolve('dist', f), 'utf8'))
  .join('\n');
for (const content of [offline, web]) {
  for (const row of JSON.parse(readFileSync('eval/gold.json', 'utf8'))) assert.ok(!content.includes(row.note));
  for (const row of JSON.parse(readFileSync('eval/input.json', 'utf8'))) assert.ok(!content.includes(row.sentence));
  assert.doesNotMatch(content, /\bsk-[a-zA-Z0-9_-]{24,}/);
  for (const token of ['DEEPSEEK_API_KEY', 'TYPEENGLISH_URL', 'typeenglish-ai-handoff', 'test-only', '合成测试'])
    assert.ok(!content.includes(token), token);
}
console.log(
  'PASS bundle checks · offline bytes',
  Buffer.byteLength(offline),
  '· no evaluation notes, evaluation prompts or test markers',
);
if (!process.argv.includes('--browser')) process.exit(0);
const server = await preview({
  configFile: false,
  base: '/english-typing-app-ai/',
  preview: { host: '127.0.0.1', port: 5193, strictPort: true },
});
const run = (arg) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/browser-check.mjs', arg], {
      stdio: 'inherit',
      windowsHide: true,
    });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('browser check failed'))));
  });
try {
  await run('http://127.0.0.1:5193/english-typing-app-ai/');
  await run('file');
} finally {
  server.httpServer.close();
}
