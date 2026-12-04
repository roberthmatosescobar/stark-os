// Prueba real de las fuentes candidatas: estado HTTP, si es un feed válido, cuántas notas trae y la fecha de la más reciente.
// Si una fuente no tiene feed conocido, lo busca en su página (<link rel="alternate" type="application/rss+xml">).
// Uso: node scripts/probe-sources.mjs fuentes/candidatas.json fuentes/resultado-prueba.json
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';

const [input = 'fuentes/candidatas.json', output = 'fuentes/resultado-prueba.json'] = process.argv.slice(2);
const { fuentes } = JSON.parse(readFileSync(input, 'utf8'));
const UA = 'Mozilla/5.0 (compatible; STARK-OS-probe/0.2; +https://github.com/roberthmatosescobar/stark-os)';
const TIMEOUT_MS = 20_000;
const CONCURRENCY = 8;

async function get(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*' }, redirect: 'follow', signal: ctrl.signal });
    const text = await res.text();
    return { status: res.status, finalUrl: res.url, text };
  } catch (err) {
    return { status: 0, finalUrl: url, text: '', error: err.name === 'AbortError' ? 'tiempo agotado' : err.message };
  } finally {
    clearTimeout(timer);
  }
}

function parseFeed(text) {
  const isFeed = /<(rss|feed|rdf:RDF)[\s>]/i.test(text);
  if (!isFeed) return { isFeed: false, items: 0, newest: null };
  const items = (text.match(/<item[\s>]/gi) || []).length + (text.match(/<entry[\s>]/gi) || []).length;
  const dates = [...text.matchAll(/<(pubDate|updated|published|dc:date)>([^<]+)<\//gi)]
    .map((m) => Date.parse(m[2].trim()))
    .filter((d) => Number.isFinite(d) && d < Date.now() + 86_400_000);
  const newest = dates.length ? new Date(Math.max(...dates)).toISOString() : null;
  return { isFeed: true, items, newest };
}

function discover(html, base) {
  const links = [...html.matchAll(/<link[^>]+>/gi)].map((m) => m[0]);
  for (const tag of links) {
    if (/rel=["']?alternate/i.test(tag) && /type=["']?application\/(rss|atom)\+xml/i.test(tag)) {
      const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
      if (href) return new URL(href.replace(/&amp;/g, '&'), base).toString();
    }
  }
  return null;
}

async function probe(src) {
  const result = { id: src.id, name: src.name, kind: src.kind, category: src.category, lang: src.lang, region: src.region, origin: src.origin };
  if (src.kind === 'indice' || src.kind === 'sitemap') {
    const r = await get(src.feed);
    const count = src.kind === 'sitemap' ? (r.text.match(/<url>/gi) || []).length : (r.text.match(/<a\s[^>]*href=/gi) || []).length;
    return { ...result, status: r.status, url: r.finalUrl, ok: r.status === 200 && count > 0, items: count, newest: null, note: r.error || (src.kind === 'sitemap' ? 'sitemap' : 'índice HTML') };
  }
  let feedUrl = src.feed;
  let note = '';
  if (!feedUrl && src.homepage) {
    const page = await get(src.homepage);
    feedUrl = page.text ? discover(page.text, page.finalUrl) : null;
    note = feedUrl ? 'feed descubierto en la página' : `sin feed en la página (HTTP ${page.status}${page.error ? ', ' + page.error : ''})`;
    if (!feedUrl) return { ...result, status: page.status, url: src.homepage, ok: false, items: 0, newest: null, note };
  }
  let r = await get(feedUrl);
  let parsed = parseFeed(r.text);
  if ((!parsed.isFeed || r.status !== 200) && src.homepage && src.kind === 'rss') {
    const page = await get(src.homepage);
    const found = page.text ? discover(page.text, page.finalUrl) : null;
    if (found && found !== feedUrl) {
      const r2 = await get(found);
      const p2 = parseFeed(r2.text);
      if (r2.status === 200 && p2.isFeed) {
        note = 'feed corregido por descubrimiento';
        feedUrl = found;
        r = r2;
        parsed = p2;
      }
    }
  }
  const ageDays = parsed.newest ? Math.round((Date.now() - Date.parse(parsed.newest)) / 86_400_000) : null;
  return {
    ...result,
    status: r.status,
    url: feedUrl,
    ok: r.status === 200 && parsed.isFeed && parsed.items > 0,
    items: parsed.items,
    newest: parsed.newest,
    ageDays,
    note: r.error || note || (parsed.isFeed ? '' : 'la respuesta no es un feed'),
  };
}

const results = [];
let next = 0;
async function worker() {
  while (next < fuentes.length) {
    const src = fuentes[next++];
    results.push(await probe(src));
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
results.sort((a, b) => a.id.localeCompare(b.id));

const ok = results.filter((r) => r.ok).length;
writeFileSync(output, JSON.stringify({ probado: new Date().toISOString(), total: results.length, ok, resultados: results }, null, 1) + '\n');
console.log(`Fuentes probadas: ${results.length} · funcionan: ${ok} · con problemas: ${results.length - ok}`);

if (process.env.GITHUB_STEP_SUMMARY) {
  const rows = results.map((r) => `| ${r.ok ? '✅' : '❌'} | ${r.name} | ${r.kind} | ${r.status} | ${r.items} | ${r.newest ? r.newest.slice(0, 10) : '—'} | ${r.note || ''} |`);
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `## Prueba de fuentes\n\n${ok} de ${results.length} funcionan.\n\n| | Fuente | Tipo | HTTP | Notas | Más reciente | Observación |\n|---|---|---|---|---|---|---|\n${rows.join('\n')}\n`,
  );
}
