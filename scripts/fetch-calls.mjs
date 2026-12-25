#!/usr/bin/env node
/**
 * The Defence Ecosystem — open calls and tenders
 * ----------------------------------------------
 * Reads the two official UK notice feeds, keeps the defence and security ones that are still open,
 * and saves them to calls.json for the page to show.
 *
 *   node scripts/fetch-calls.mjs --write=calls.json            the first run looks back 28 days, later runs 4
 *   node scripts/fetch-calls.mjs --write=calls.json --days=60  look back further by hand
 *
 * Sources (both open data, Open Government Licence v3.0, no key needed):
 *   Find a Tender     https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages
 *   Contracts Finder  https://www.contractsfinder.service.gov.uk/Published/Notices/OCDS/Search
 *
 * If one feed is down, the notices already saved from it are kept. If both are down, nothing is changed and it exits 2.
 * No names, emails or phone numbers of buyers' staff are saved. No dependencies (Node 18+).
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

/* buyer name -> the organisation's id on the map. First match wins. null = a defence or security buyer with no entry of its own */
export const BUYERS = [
  [/defence science (and|&) technology lab|\bdstl\b/i, 'dstl'],
  [/defence (and|&) security accelerator|\bdasa\b/i, 'dasa'],
  [/uk defence innovation|\bukdi\b/i, 'ukdi'],
  [/defence infrastructure org|\bdio\b/i, 'dio'],
  [/submarine delivery agency/i, 'sda'],
  [/defence digital|digital (and|&) data.*armament/i, 'ddig'],
  [/defence equipment (and|&) support|\bde ?& ?s\b/i, 'des'],
  [/national armaments director/i, 'nad'],
  [/atomic weapons establishment|\bawe\b/i, 'awe'],
  [/uk space agency/i, 'spaceagency'],
  [/national cyber security centre/i, 'ncsc'],
  [/border force/i, 'borderforce'],
  [/police digital service/i, 'pds'],
  [/home office/i, 'ho'],
  [/navy command|royal navy/i, 'navy'],
  [/air command|royal air force/i, 'air'],
  [/ministry of defence|\bmod\b|army hq|british army|strategic command|defence (academy|medical|intelligence|support|geographic|electronics|business|nuclear)|uk hydrographic|bluelight commercial|british transport police|metropolitan police|national crime agency/i, null],
];
/* any other buyer counts only when the notice itself is for the armed forces: by its main code, or in its title */
const CPV = /^(353|354|355|356|357|506|7522|8060)/, MIL = /\b(military|armed forces|defence sector|warships?|ammunition)\b/i;

const iso = d => d.toISOString().slice(0, 19);
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
export function buyerId(name) { for (const [re, id] of BUYERS) if (re.test(name)) return { hit: true, id }; return { hit: false, id: null }; }

/* one OCDS release -> { drop: true } when closed, a row for calls.json, or null when it isn't defence */
export function toCall(r, src, today = new Date().toISOString().slice(0, 10)) {
  const t = r?.tender || {}, tags = r?.tag || [], ocid = r?.ocid; if (!ocid) return null;
  const buyer = clean(r.buyer?.name || (r.parties || []).find(p => (p.roles || []).includes('buyer'))?.name);
  const b = buyerId(buyer), first = t.classification || (t.items || []).flatMap(i => i.additionalClassifications || [])[0];
  if (!b.hit && !CPV.test(first?.id || '') && !MIL.test(t.title || '')) return null;
  if (tags.some(x => /award|contract|cancel|termination/i.test(x)) || /cancel|complete|unsuccessful|withdrawn/i.test(t.status || '') || /^\W*(closed|cancelled|withdrawn)\b/i.test(t.title || '')) return { drop: true, k: ocid };
  const planning = tags.some(x => /^planning/i.test(x)) || t.status === 'planned' || t.status === 'planning';
  const c = t.tenderPeriod?.endDate || t.expressionOfInterestDeadline || '', close = /^\d{4}-\d\d-\d\d/.test(c) ? c.slice(0, 10) : '';
  if (close && close < today) return { drop: true, k: ocid };
  const age = (Date.parse(today) - Date.parse(r.date)) / 864e5; if (!close && age > (planning ? 270 : 60)) return { drop: true, k: ocid };
  const title = clean(t.title); if (!title || !buyer) return null;
  const doc = (t.documents || []).find(d => d.documentType === 'tenderNotice' && /^https:\/\/www\.contractsfinder/.test(d.url || ''));
  const u = src === 'fts' ? `https://www.find-tender.service.gov.uk/Notice/${encodeURIComponent(r.id)}` : doc?.url || `https://www.contractsfinder.service.gov.uk/Notice/${encodeURIComponent(String(r.id).replace(/-\d+$/, ''))}`;
  const v = t.value?.currency === 'GBP' && t.value.amount > 1 ? Math.round(t.value.amount) : 0;
  const row = { k: ocid, src, t: title.slice(0, 200), b: buyer, s: planning ? 'planning' : 'tender', p: String(r.date).slice(0, 10), u };
  if (b.id) row.o = b.id; if (close) row.c = close; if (v) row.v = v;
  const kind = clean(t.classification?.description); if (kind) row.d = kind.slice(0, 120);
  if (t.suitability?.sme || (t.lots || []).some(l => l?.suitability?.sme)) row.sme = true;
  return row;
}

async function get(url, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'defence-ecosystem open calls (github.com/juliusdavidson1987-del/Defence-ecosystem)' }, signal: AbortSignal.timeout(60000) });
      if (r.ok) return await r.json();
      if (i >= tries || (r.status < 500 && r.status !== 429)) throw new Error('HTTP ' + r.status);
      await new Promise(f => setTimeout(f, Math.min(90, Number(r.headers.get('retry-after')) || 5 * i) * 1000));
    } catch (e) { if (i >= tries || /^HTTP 4(?!29)/.test(e.message)) throw e; await new Promise(f => setTimeout(f, 4000 * i)); }
  }
}
export async function readFeed(src, days, fetchPage = get, maxPages = 400) {
  const from = iso(new Date(Date.now() - days * 864e5)); let n = 0; const got = new Map();
  let url = src === 'fts' ? `https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages?limit=100&updatedFrom=${from}`
    : `https://www.contractsfinder.service.gov.uk/Published/Notices/OCDS/Search?limit=100&stages=planning,tender&publishedFrom=${from}`;
  for (let page = 0; url && page < maxPages; page++) {
    const d = await fetchPage(url), rel = d?.releases; if (!Array.isArray(rel)) throw new Error('unexpected answer');
    for (const r of rel) { n++; const c = toCall(r, src); if (c && (!got.has(c.k) || (r.date || '') > got.get(c.k).date)) got.set(c.k, { date: r.date || '', c }); }
    if (page % 25 === 24) console.log(`  ${src}: ${n} notices read, back to ${String(rel.at(-1)?.date).slice(0, 10)}`);
    const next = d.links?.next; url = rel.length && next && next !== url ? next : null;
    if (url) await new Promise(f => setTimeout(f, fetchPage === get ? 250 : 0));
  }
  return { n, rows: [...got.values()].map(x => x.c) };
}
/* old saved notices + new ones -> what is open now, one row per notice */
export function merge(old, fresh, today = new Date().toISOString().slice(0, 10)) {
  const m = new Map(old.map(c => [c.k, c])); for (const c of fresh) { if (c.drop) m.delete(c.k); else m.set(c.k, c); }
  const seen = new Set();
  return [...m.values()].filter(c => c.c ? c.c >= today : (Date.parse(today) - Date.parse(c.p)) / 864e5 <= (c.s === 'planning' ? 270 : 60))
    .sort((a, b) => (a.src === 'cf') - (b.src === 'cf') || (b.p || '').localeCompare(a.p || ''))
    .filter(c => { const k = (c.t + '|' + c.b).toLowerCase().replace(/[^a-z0-9|]+/g, ''); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => (a.s === 'planning') - (b.s === 'planning') || (a.c || '9').localeCompare(b.c || '9') || a.t.localeCompare(b.t));
}

async function main() {
  const arg = k => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=').slice(1).join('='), out = arg('write') || 'calls.json';
  let prev = { calls: [] }; try { prev = JSON.parse(fs.readFileSync(out, 'utf8')); } catch { /* first run */ }
  const days = Number(arg('days')) || (prev.calls?.length ? 4 : 28), fresh = [], sources = {}; let up = 0;
  for (const src of ['fts', 'cf']) {
    try { const r = await readFeed(src, days); fresh.push(...r.rows); sources[src] = { ok: true, read: r.n, kept: r.rows.filter(x => !x.drop).length }; up++; }
    catch (e) { sources[src] = { ok: false, error: e.message }; }
    console.log(src, JSON.stringify(sources[src]));
  }
  if (!up) { console.error('Neither feed answered. calls.json was left as it was.'); process.exit(2); }
  const calls = merge(prev.calls || [], fresh);
  fs.writeFileSync(out, JSON.stringify({ generated: new Date().toISOString(), licence: 'Open Government Licence v3.0', sources, calls }, null, 0) + '\n');
  console.log(`${calls.length} open notices saved to ${out} (${calls.filter(c => c.s === 'tender').length} open to bid, ${calls.filter(c => c.s === 'planning').length} early notices)`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
