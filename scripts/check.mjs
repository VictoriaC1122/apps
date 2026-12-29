import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFile(resolve(root, path), 'utf8');
const digest = data => createHash('sha256').update(data).digest('hex').slice(0, 12);
const context = { window: {} };
vm.runInNewContext(await read('i18n-config.js'), context);
const config = JSON.parse(JSON.stringify(context.window.PORTFOLIO_CONFIG));
const locales = JSON.parse(await read('data/languages.json'));
const catalog = JSON.parse(await read('data/catalog.json'));
assert.equal(config.complete, true, 'Preview builds must never be published');
assert.equal(config.locales.length, 50);
assert.deepEqual(config.apps, catalog);
assert.deepEqual(config.locales.map(({ file, ...locale }) => locale), locales);
const study = catalog.find(app => app.id === '6852306712');
assert.equal(study.status, 'released');
assert.equal(study.version, '1.0');
assert.equal(Object.hasOwn(study, 'website'), false, 'Strategic Management should link only to the App Store');
assert.deepEqual(study.url, {
  zh: 'https://apps.apple.com/tw/app/%E7%AD%96%E7%95%A5%E7%AE%A1%E7%90%86/id6852306712?uo=4',
  en: 'https://apps.apple.com/us/app/%E7%AD%96%E7%95%A5%E7%AE%A1%E7%90%86-strategic-management/id6852306712?uo=4',
});
const studyIcon = await readFile(resolve(root, study.icon));
assert.equal(createHash('sha256').update(studyIcon).digest('hex'),
  '96a8ee214b8f05adffc11af48b815e219daeccaef9ec4cea467d117ccc22e3ca',
  'Strategic Management must use the verified 512px App Store icon');
const keySet = Object.keys(config.defaultMessages.ui).sort();
const appSet = catalog.map(app => app.id).sort();
for (const locale of config.locales) {
  const data = await read(`locales/${locale.file}`);
  assert.equal(locale.file, `${locale.code}.${digest(data)}.json`, 'Locale asset hash is stale');
  const payload = JSON.parse(data);
  assert.equal(payload.locale, locale.code);
  assert.deepEqual(Object.keys(payload.ui).sort(), keySet);
  assert.deepEqual(Object.keys(payload.apps).sort(), appSet);
  const copy = payload.apps[study.id];
  assert.equal(copy.title, locale.code.startsWith('zh') ? '策略管理' : 'Strategic Management');
  for (const count of ['96', '63']) assert(copy.description.includes(count), `${locale.code}: check study material counts`);
  if (locale.code === 'zh-Hant') assert.deepEqual(payload, config.defaultMessages);
  for (const app of Object.values(payload.apps)) {
    assert.deepEqual(Object.keys(app).sort(), ['description', 'highlight', 'title']);
    assert(Object.values(app).every(text => typeof text === 'string' && text.trim() && !/[<>]/.test(text)));
  }
}
const html = await read('index.html');
assert(!/\{\{[A-Z_]+\}\}/.test(html));
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
assert.equal(new Set(ids).size, ids.length, 'HTML IDs must be unique');
for (const match of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
  const url = new URL(match[1], 'https://example.test/apps/');
  if (url.origin !== 'https://example.test') continue;
  if (url.pathname !== '/apps/') {
    const file = decodeURIComponent(url.pathname.slice('/apps/'.length));
    await access(resolve(root, file));
    if (url.searchParams.has('v')) assert.equal(url.searchParams.get('v'), digest(await read(file)), `Outdated HTML cache key: ${file}`);
  }
  if (url.hash) assert(ids.includes(url.hash.slice(1)), `Missing anchor ${url.hash}`);
}
for (const match of html.matchAll(/data-i18n(?:-label)?="([^"]+)"/g)) assert(keySet.includes(match[1]), `Unknown template message: ${match[1]}`);
console.log(`Verified ${config.locales.length} complete locales × ${keySet.length + appSet.length * 3} messages, ${appSet.length} apps, asset hashes, HTML links and anchors.`);
