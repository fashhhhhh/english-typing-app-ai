// node scripts/build-phonetics.mjs [含 en_US.txt、en_UK.txt、LICENSE 的目录]
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const data = join(root, 'src/data');
const base = 'https://raw.githubusercontent.com/open-dict-data/ipa-dict/972cd67dd5f96bc5660e28070cde26e3928abcd7/';
async function source(name) {
  if (process.argv[2]) return readFile(join(process.argv[2], name), 'utf8');
  const response = await fetch(base + (name === 'LICENSE' ? '' : 'data/') + name);
  if (!response.ok) throw new Error(name + ' ' + response.status);
  return response.text();
}

const words = new Set();
for (const file of (await readdir(data)).filter(f => f.endsWith('-words.json'))) {
  for (const [word] of JSON.parse(await readFile(join(data, file), 'utf8'))) words.add(word.toLowerCase());
}
const output = new Map();
for (const [i, accent] of ['US', 'UK'].entries()) {
  const raw = await source('en_' + accent + '.txt');
  for (const row of raw.split(/\r?\n/)) {
    const [word, ipa] = row.split('\t');
    const key = word.toLowerCase();
    if (!ipa || !words.has(key)) continue;
    if (!output.has(key)) output.set(key, ['', '']);
    output.get(key)[i] = ipa.split(',')[0].trim();
  }
}
if (output.size < words.size / 2) throw new Error('音标源数据不完整');
for (const [i, accent] of ['us', 'uk'].entries()) {
  const rows = [...output].sort().filter(([,ipa]) => ipa[i]).map(([word, ipa]) => [word, ipa[i]]);
  await writeFile(join(data, 'phonetics-' + accent + '.json'), JSON.stringify(Object.fromEntries(rows)));
}
await writeFile(join(data, 'ipa-license.txt'), await source('LICENSE'));
console.log(output.size, '/', words.size);
