#!/usr/bin/env node
/**
 * The Defence Ecosystem — link checker (data.json)
 * ------------------------------------------------
 * Checks every website address held in data.json, exactly as the page shows it.
 *
 *   node scripts/check-links.mjs data.json                             report only (as before)
 *   node scripts/check-links.mjs data.json --write=link-status.json    also save the results
 *
 * The page reads link-status.json. An address becomes a clickable link once it passes, and goes back to
 * plain text after failing two checks running, so one bad night doesn't remove a good link.
 *
 *   ok       the site answered, and any redirect stayed on the same site (www is tried too)
 *   moved    it answered but sent us to a different site. It shows as plain text until the entry is updated, because a
 *            lapsed address can be bought by anyone (three were found leading to betting and streaming sites)
 *   blocked  the site refuses automated checks (401, 403, 429...): neither passed nor failed
 *   dead     no answer, or an error page
 *
 * Exit 0 if nothing is dead, 1 if anything is, 2 if it could not run. No dependencies (Node 18+).
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const URL_RE = /\b(?:[a-z0-9-]+\.)+(?:brussels|capital|systems|technology|solutions|ventures|partners|[a-z]{2,6})(?:\/[^\s·,)]*)?/gi;          // same pattern the page uses
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
export const linkKey = u => String(u).trim().replace(/^https?:\/\//i, '').replace(/[.,;·]+$/, '').replace(/\/+$/, '').replace(/^[^/]+/, h => h.toLowerCase());
export const urlsIn = t => [...new Set((String(t || '').replace(EMAIL_RE, ' ').match(URL_RE) || []).map(linkKey))].filter(Boolean);

/* the registrable part of a hostname: example.co.uk, example.com */
const TWO = new Set(['co', 'com', 'org', 'net', 'gov', 'gob', 'gouv', 'go', 'gv', 'mil', 'mod', 'ac', 'edu', 'or', 'police', 'nhs', 'ltd', 'plc']);
export function site(host) { const p = host.toLowerCase().replace(/^www\./, '').split('.'); if (p.length <= 2) return p.join('.'); return (p.at(-1).length === 2 && TWO.has(p.at(-2)) ? p.slice(-3) : p.slice(-2)).join('.'); }

export function classify(startHost, status, finalUrl) {
  if ([401, 403, 405, 406, 429, 451, 503, 999].includes(status)) return 'blocked';
  if (!status || status >= 400) return 'dead';
  try { return site(new URL(finalUrl).hostname) === site(startHost) ? 'ok' : 'moved'; } catch { return 'ok'; }
}
/* a lapsed address often still answers, with a page selling the name or a betting site */
export const PARKED = /href\s*=\s*["']\/lander|sedoparking|sedo\.com\/search|afternic\.com|hugedomains|domain (?:name )?(?:is|may be) for sale|buy this domain|domain for sale|this domain is parked|parkingcrew|<title>[^<]*(?:casino|togel|slot gacor|sportsbook|betting)/i;
export async function parked(url, fetcher = fetch) { const c = new AbortController(), t = setTimeout(() => c.abort(), 15000); try { const r = await fetcher(url, { redirect: 'follow', signal: c.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; DefenceEcosystem-linkcheck/2.0)', Accept: 'text/html,*/*' } }); if (!r.body?.getReader) return false; const rd = r.body.getReader(), d = new TextDecoder(); let s = ''; while (s.length < 60000) { const x = await rd.read(); if (x.done) break; s += d.decode(x.value, { stream: true }); } rd.cancel().catch(() => {}); return PARKED.test(s); } catch { return false; } finally { clearTimeout(t); } }
const PLAIN_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
async function attempt(url, method, fetcher, ua) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 15000);
  try { const res = await fetcher(url, { method, redirect: 'follow', signal: ctrl.signal, headers: { 'User-Agent': ua || 'Mozilla/5.0 (compatible; DefenceEcosystem-linkcheck/2.0)', Accept: 'text/html,*/*' } });
    try { await res.body?.cancel(); } catch {} return { status: res.status, url: res.url || url }; }
  catch (e) { return { status: 0, url, err: e.name === 'AbortError' ? 'timeout' : (e.cause && e.cause.code) || e.message }; }
  finally { clearTimeout(t); }
}
export async function checkOne(key, fetcher = fetch) {
  const host = key.split('/')[0]; let r = null;
  for (const url of ['https://' + key, 'http://' + key]) {                  // a few older sites only answer on http
    for (const m of ['HEAD', 'GET']) { r = await attempt(url, m, fetcher); if (r.status && r.status < 400) return { key, ...r, result: classify(host, r.status, r.url) }; }
    if (r.status) break;
  }
  // some sites answer unknown programs with "not found": ask once more the way a normal browser would
  if (r.status === 404 || r.status >= 500 && r.status !== 503) { const b = await attempt('https://' + key, 'GET', fetcher, PLAIN_UA); if (b.status && b.status < 400) return { key, ...b, result: classify(host, b.status, b.url) }; }
  // many military and government sites only exist with www in front
  if (!r.status && !/^www\./.test(host)) { const w = await attempt('https://www.' + key, 'GET', fetcher); if (w.status && w.status < 400 && classify(host, w.status, w.url) === 'ok') return { key, ...w, result: 'ok', www: true }; }
  return { key, ...r, result: classify(host, r.status, r.url) };
}
export function merge(prev, results, today) {
  const links = {};
  for (const r of results) { const p = prev[r.key] || {}; const e = { ok: false, fails: 0, result: r.result, checked: today };
    if (r.result === 'ok') { e.ok = true; if (r.www) e.www = true; }
    else if (r.result === 'moved') { e.moved = true; e.why = r.url; }
    else if (r.result !== 'dead') { e.ok = !!p.ok; e.fails = p.fails || 0; if (p.www) e.www = true; }   // blocked: leave it as it was
    else { e.fails = (p.fails || 0) + 1; e.ok = !!p.ok && e.fails < 2; if (p.www) e.www = true; e.why = String(r.status || r.err || ''); }
    links[r.key] = e; }
  return links;
}

async function main() {
  const args = process.argv.slice(2), file = args.find(a => !a.startsWith('--')), opt = n => (args.find(a => a.startsWith('--' + n + '=')) || '').split('=').slice(1).join('=');
  if (!file || !fs.existsSync(file)) { console.error('Usage: node check-links.mjs <data.json> [--write=link-status.json] [--json] [--concurrency=N]'); process.exit(2); }
  const data = JSON.parse(fs.readFileSync(file, 'utf8')), where = new Map();
  for (const n of data.nodes || []) for (const k of [...urlsIn(n.entry), ...urlsIn(n.entry_point && (n.entry_point.u || n.entry_point))]) { if (!where.has(k)) where.set(k, n); }
  const keys = [...where.keys()], results = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(parseInt(opt('concurrency')) || 16, keys.length) }, async () => { while (i < keys.length) { const r = await checkOne(keys[i++]); if (r.result === 'ok' && await parked(r.url)) { r.result = 'moved'; r.url = 'a parked or unrelated page (' + r.url + ')'; } results.push(r); } }));
  const by = r => results.filter(x => x.result === r).sort((a, b) => a.key.localeCompare(b.key)); const dead = by('dead');
  if (results.length > 50 && by('ok').length < results.length * 0.2) { console.error(`Only ${by('ok').length} of ${results.length} answered. That looks like a network problem, so nothing was saved.`); process.exit(2); }
  const out = opt('write');
  if (out) { let prev = {}; try { prev = JSON.parse(fs.readFileSync(out, 'utf8')).links || {}; } catch {}
    const today = new Date().toISOString().slice(0, 10), links = merge(prev, results, today); const sorted = Object.fromEntries(Object.keys(links).sort().map(k => [k, links[k]]));
    fs.writeFileSync(out, JSON.stringify({ checked: today, counts: { total: results.length, clickable: Object.values(links).filter(l => l.ok).length, ok: by('ok').length, moved: by('moved').length, blocked: by('blocked').length, dead: dead.length }, links: sorted }, null, 1) + '\n'); }
  if (args.includes('--json')) console.log(JSON.stringify({ checked: results.length, dead }, null, 2));
  else { console.log(`\nLink check: ${results.length} addresses. ${by('ok').length} fine, ${by('moved').length} moved, ${by('blocked').length} refuse automated checks, ${dead.length} dead.`);
    const show = (t, l, f) => { if (l.length) { console.log('\n' + t); for (const r of l) console.log(`  ${f(r)}  ${r.key}  [${where.get(r.key).id}] ${where.get(r.key).label}`); } };
    show('DEAD', dead, r => r.status || r.err); show('MOVED TO A DIFFERENT SITE (check, then update the entry)', by('moved'), r => '-> ' + r.url); show('REFUSES AUTOMATED CHECKS (open by hand)', by('blocked'), r => r.status); }
  process.exit(dead.length ? 1 : 0);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
