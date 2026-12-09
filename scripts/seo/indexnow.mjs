// Tells Bing (and through IndexNow, Yandex, Seznam, Naver) which sharpit.app pages changed, so
// ChatGPT search and Copilot, which read Bing's index, see new copy within a day.
// Run daily by .github/workflows/indexnow.yml. The key is public by design: it is the file
// apps/hub/public/<key>.txt that proves we own the host.
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HOST = 'sharpit.app';
const SITEMAP = `https://${HOST}/sitemap.xml`;
const PUBLIC_DIR = new URL('../../apps/hub/public/', import.meta.url);
const DAY_MS = 86_400_000;

/** The key is the name of the 32-hex-character .txt file in the hub's public folder. */
export function findKey(files) {
  const file = files.find((name) => /^[0-9a-f]{32}\.txt$/.test(name));
  if (!file) throw new Error('no IndexNow key file in apps/hub/public');
  return file.slice(0, -4);
}

/** Sitemap URLs whose lastmod falls within the last `days` days of `today`. */
export function recentUrls(xml, today, days) {
  const since = new Date(today.getTime() - days * DAY_MS).toISOString().slice(0, 10);
  return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)]
    .map(([, entry]) => ({
      loc: entry.match(/<loc>(.*?)<\/loc>/)?.[1],
      lastmod: entry.match(/<lastmod>(.*?)<\/lastmod>/)?.[1]?.slice(0, 10),
    }))
    .filter(({ loc, lastmod }) => loc && lastmod && lastmod >= since)
    .map(({ loc }) => loc);
}

export function payload(key, urlList) {
  return { host: HOST, key, keyLocation: `https://${HOST}/${key}.txt`, urlList };
}

async function main() {
  const days = Number(process.env.INDEXNOW_DAYS ?? 2);
  const key = findKey(readdirSync(PUBLIC_DIR));
  const xml = await (await fetch(SITEMAP)).text();
  const urls = recentUrls(xml, new Date(), days);
  if (urls.length === 0) {
    console.log(`No page changed in the last ${days} days.`);
    return;
  }
  const response = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload(key, urls)),
  });
  console.log(`IndexNow answered ${response.status} for ${urls.length} URLs:\n${urls.join('\n')}`);
  if (!response.ok) process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
