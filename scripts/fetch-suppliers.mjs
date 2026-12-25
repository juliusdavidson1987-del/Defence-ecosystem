#!/usr/bin/env node
/**
 * The Defence Ecosystem — who supplies whom
 * -----------------------------------------
 * Works out real supplier links from official payment and contract records and saves them to suppliers.json.
 *
 *   node scripts/fetch-suppliers.mjs data.json --write=suppliers.json
 *
 *   UK  every payment over £25,000 published by the Ministry of Defence, the latest 36 months available
 *       https://www.gov.uk/government/collections/mod-finance-transparency-dataset  (Open Government Licence v3.0)
 *   US  Department of Defense contract spending on USAspending.gov, the last three US financial years
 *       https://api.usaspending.gov  (public domain)
 *
 *   Contract award notices from Find a Tender and Contracts Finder (the last 35 days each time; older ones are kept)
 *       https://www.find-tender.service.gov.uk  https://www.contractsfinder.service.gov.uk  (Open Government Licence v3.0)
 *
 * Add --names=file.txt to list every company name that was matched, so the matches can be checked by eye.
 * A link is kept only when both ends are on the map: see match-org.mjs for how names are matched.
 * The log lists the biggest UK suppliers that are not on the map, as a guide to what to add next.
 * If one source fails, the links already saved from it are kept. No dependencies (Node 18+).
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { matcher, norm } from './match-org.mjs';

const UA = { 'user-agent': 'defence-ecosystem supplier links (github.com/juliusdavidson1987-del/Defence-ecosystem)' };
const wait = ms => new Promise(f => setTimeout(f, ms));
async function get(url, opt = {}, tries = 4) { for (let i = 1; ; i++) { try { const r = await fetch(url, { ...opt, headers: { ...UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(90000) }); if (r.ok) return r; if (i >= tries || r.status < 500 && r.status !== 429) throw new Error('HTTP ' + r.status + ' ' + url); const ra = Number(r.headers.get('retry-after')); if (ra) await wait(Math.min(180, ra) * 1000); } catch (e) { if (i >= tries || /^HTTP 4(?!29)/.test(e.message)) throw e; } await wait(4000 * i); } }

/* ---------- reading the files ---------- */
export function unzip(buf, name) {                                    // one named file out of a zip (an .ods is a zip)
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error('not a zip');
  let p = buf.readUInt32LE(e + 16); for (let i = buf.readUInt16LE(e + 10); i > 0; i--) { const m = buf.readUInt16LE(p + 10), cs = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    if (buf.toString('utf8', p + 46, p + 46 + nl) === name) { const s = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), d = buf.subarray(s, s + cs); return (m ? zlib.inflateRawSync(d) : d).toString('utf8'); } p += 46 + nl + xl + cl; }
  throw new Error('no ' + name);
}
const ent = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
export function odsRows(buf) { const x = unzip(buf, 'content.xml'), out = [];
  for (const [, row] of x.matchAll(/<table:table-row\b[^>]*?(?<!\/)>([\s\S]*?)<\/table:table-row>/g)) { const c = [];
    for (const m of row.matchAll(/<table:(?:covered-)?table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g)) { const a = m[1], k = +(a.match(/number-columns-repeated="(\d+)"/)?.[1] || 1), ty = a.match(/office:value-type="([^"]+)"/)?.[1]; const v = ty === 'float' || ty === 'currency' ? a.match(/office:value="([^"]+)"/)?.[1] : ty === 'date' ? a.match(/office:date-value="([^"]+)"/)?.[1] : [...(m[2] || '').matchAll(/<text:p\b[^>]*?(?:\/>|>([\s\S]*?)<\/text:p>)/g)].map(p => ent((p[1] || '').replace(/<text:s[^>]*\/>/g, ' ').replace(/<[^>]+>/g, ''))).join(' '); for (let i = 0; i < (k < 60 ? k : 1); i++) c.push(v || ''); }
    if (c.some(Boolean)) out.push(c); }
  return out; }
export function csvRows(buf) { let s = new TextDecoder('utf-8').decode(buf); if (s.includes('\uFFFD')) s = new TextDecoder('windows-1252').decode(buf); s = s.replace(/^\uFEFF/, ''); const out = []; let r = [], c = '', q = false;
  for (let i = 0; i < s.length; i++) { const ch = s[i]; if (q) { if (ch === '"') { if (s[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"') q = true; else if (ch === ',') { r.push(c); c = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; r.push(c); c = ''; if (r.some(Boolean)) out.push(r); r = []; } else c += ch; }
  r.push(c); if (r.some(Boolean)) out.push(r); return out; }
/* which part of the MOD paid -> its id on the map */
export function ukBuyer(entity, area) { const e = norm(entity), a = norm(area); if (/science and technology lab/.test(e)) return 'dstl'; if (/hydrographic|ukho|museum|royal hospital|deca/.test(e)) return null;
  if (/^(defence equipment and support|des bespoke)/.test(a)) return 'des'; if (/^strategic command|^cyber and specialist/.test(a)) return 'csoc'; if (/^(defence infrastructure org|dio ssg)/.test(a)) return 'dio'; if (/^air command/.test(a)) return 'air'; if (/^navy command/.test(a)) return 'navy'; if (/^army command/.test(a)) return 'army'; if (/^head office/.test(a)) return 'headoffice'; if (/^defence nuclear/.test(a)) return 'dno'; return null; }
export function payments(rows) { const h = rows.slice(0, 15).findIndex(r => r.some(x => /supplier/i.test(x)) && r.some(x => /^\s*(total|amount)\s*$/i.test(x))); if (h < 0) throw new Error('no heading row'); const H = rows[h].map(x => x.trim().toLowerCase()), at = w => H.findIndex(x => x.includes(w)), s = at('supplier name'), e = at('entity'), ar = at('expense area'), t = H.findIndex(x => /^(total|amount)$/.test(x)); const o = [];
  for (const r of rows.slice(h + 1)) { const v = Number(String(r[t] || '').replace(/[£,\s]/g, '').replace(/^\((.*)\)$/, '-$1')), n = (r[s] || '').trim(); if (n && Number.isFinite(v) && v) o.push({ n, v, b: ukBuyer(r[e] || '', r[ar] || '') }); } return o; }

const MON = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
async function uk(match, log = console.log) {
  const col = await (await get('https://www.gov.uk/api/content/government/collections/mod-finance-transparency-dataset')).json();
  const pubs = (col.links?.documents || []).filter(d => /spending over £25,000/i.test(d.title) && /20\d\d$/.test(d.title.trim())).map(d => ({ y: +d.title.trim().slice(-4), p: d.base_path })).sort((a, b) => b.y - a.y).slice(0, 4);
  const files = []; for (const q of pubs) { const d = await (await get('https://www.gov.uk/api/content' + q.p)).json(); for (const a of d.details?.attachments || []) { const m = String(a.title).toLowerCase().match(/(january|february|march|april|may|june|july|august|september|october|november|december)\s+(20\d\d)/); if (m && /\.(ods|csv)$/i.test(a.url || '')) files.push({ m: `${m[2]}-${String(MON.indexOf(m[1]) + 1).padStart(2, '0')}`, u: a.url }); } }
  files.sort((a, b) => b.m.localeCompare(a.m)); const use = files.slice(0, 36), sum = new Map(), miss = new Map(); let n = 0, total = 0, hit = 0; if (use.length < 6) throw new Error('only ' + use.length + ' monthly files found');
  for (const f of use) { let rows; try { const b = Buffer.from(await (await get(f.u)).arrayBuffer()); rows = payments(/\.ods$/i.test(f.u) ? odsRows(b) : csvRows(b)); } catch (e) { log('  skipped', f.m, e.message); continue; }
    for (const r of rows) { n++; total += r.v; const id = match(r.n, 'uk'); if (!id) { const k = norm(r.n), x = miss.get(k) || { n: r.n, v: 0 }; x.v += r.v; miss.set(k, x); continue; } if (!r.b || id === r.b) continue; hit += r.v; const k = id + '|' + r.b, x = sum.get(k) || { s: id, b: r.b, v: 0, n: 0, f: f.m, l: f.m, c: 'GBP' }; x.v += r.v; x.n++; if (f.m < x.f) x.f = f.m; if (f.m > x.l) x.l = f.m; sum.set(k, x); } await wait(150); }
  const links = [...sum.values()].filter(x => x.v >= 25000).map(x => ({ ...x, v: Math.round(x.v) })); log(`UK: ${n} payments in ${use.length} months, ${links.length} links, ${Math.round(hit / total * 100)}% of the money matched`);
  log('Biggest UK suppliers not on the map:'); [...miss.values()].sort((a, b) => b.v - a.v).slice(0, 60).forEach(x => log(`  £${(x.v / 1e6).toFixed(0)}m  ${x.n}`));
  return { info: { from: use.at(-1).m, to: use[0].m, payments: n, url: 'https://www.gov.uk/government/collections/mod-finance-transparency-dataset' }, links };
}
const US = [['Department of the Navy', 'us_navy'], ['Department of the Army', 'us_army'], ['Department of the Air Force', 'us_af'], ['Defense Logistics Agency', 'us_dla'], ['Defense Health Agency', 'us_dha'], ['Missile Defense Agency', 'mda'], ['Defense Information Systems Agency', 'us_disa'], ['U.S. Special Operations Command', 'us_socom'], ['Defense Advanced Research Projects Agency', 'darpa'], ['Defense Threat Reduction Agency', 'dtra']];
async function us(match, log = console.log, pages = 15) {
  const now = new Date(), fy = now.getUTCFullYear() + (now.getUTCMonth() >= 9 ? 1 : 0), from = `${fy - 3}-10-01`, to = now.toISOString().slice(0, 10), sum = new Map(); let n = 0;
  for (const [name, b] of US) for (let page = 1; page <= pages; page++) {
    const d = await (await get('https://api.usaspending.gov/api/v2/search/spending_by_category/recipient/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ filters: { agencies: [{ type: 'awarding', tier: 'subtier', name }], time_period: [{ start_date: from, end_date: to }], award_type_codes: ['A', 'B', 'C', 'D'] }, limit: 100, page }) })).json();
    for (const r of d.results || []) { n++; if (!(r.amount >= 100000)) continue; const id = match(r.name, 'us'); if (!id || id === b) continue; const k = id + '|' + b, x = sum.get(k) || { s: id, b, v: 0, c: 'USD', f: from.slice(0, 7), l: to.slice(0, 7) }; x.v += r.amount; sum.set(k, x); }
    if (!d.page_metadata?.hasNext) break; await wait(120); }
  const links = [...sum.values()].map(x => ({ ...x, v: Math.round(x.v) })); log(`US: ${n} supplier totals read, ${links.length} links`);
  return { info: { from: from.slice(0, 7), to: to.slice(0, 7), url: 'https://www.usaspending.gov' }, links };
}

/* ---------- contract award notices: what the work was ---------- */
export const DEF_BUYER = /ministry of defence|defence (equipment|infrastructure|science|digital|nuclear)|\bdstl\b|submarine delivery|\bawe\b|royal navy|navy command|army (hq|headquarters|command)|air command|strategic command|hydrographic/i;
export function tidyTitle(t) { let x = String(t || '').replace(/\s+/g, ' ').trim(), y;
  do { y = x; x = x.replace(/^\*+[^*]*\*+\s*/, '').replace(/^UK\d+\s*[-–:]?\s*(Notice|Contract \w+( Notice)?)?\s*[-–:]\s*/i, '').replace(/^\(?\d{6,}\)?\s*[-–:]?\s*/, '').replace(/^(?!AN\/)\(?[A-Z]{2,7}\d*\/\S+\)?\s*[-–:]?\s*/, '').replace(/^CF-AWARD-\d+\s*-?\s*/, '').replace(/^(contracts? finder )?(awarded contract|contract award( notice)?)\s*(for\s+\S+\/\S+)?\s*[-–:]?\s*/i, '')
      .replace(/[\s,._–-]*\(?\b(CF CAN|CF CA|CF[- ]Transparency|CAN|TN|UK\d+|UK\d+ Contract Award Notif\w*|contracts? finder awarded contract|awarded contract|contract award not\w+|contract details notice|redacted contract)\)?\s*$/i, '').replace(/\s*[-–:]?\s*\(?\d{8,}\)?$/, '').trim(); } while (x !== y);
  return (x.match(/[A-Za-z]{4,}/g) || []).length >= 2 || /^[A-Z][a-z]{3,}/.test(x) && x.length > 9 ? x : ''; }
export const tidyBuyer = b => { const x = String(b).replace(/\s*\(.*\)$/, '').trim(); if (/^awe\b/i.test(x)) return 'AWE'; return x === x.toUpperCase() && x.includes(' ') ? x.toLowerCase().replace(/\b(?!of\b|and\b|for\b)[a-z]/g, c => c.toUpperCase()) : x; };
export function awardRows(releases, match, src) { const out = [];
  for (const r of releases) { const buyer = r.buyer?.name || (r.parties || []).find(p => (p.roles || []).includes('buyer'))?.name || ''; if (!DEF_BUYER.test(buyer)) continue;
    for (const a of r.awards || []) { const sup = a.suppliers || []; for (const s of sup) { const o = match(s.name, 'uk'); if (!o) continue; const c = (r.contracts || []).find(x => x.awardID === a.id) || {}, v = c.value || a.value || {}, t = tidyTitle(a.title) || tidyTitle(r.tender?.title); if (/cancel|unsuccess/.test(a.status || '')) continue;
      if (/dynamic market/i.test(a.title || r.tender?.title || '')) { if (/commercial ?x/i.test(a.title || r.tender?.title || '')) out.push({ o, cx: 1 }); continue; }
      if (t) out.push({ o, t: t.slice(0, 140), v: v.currency === 'GBP' && v.amount > 1 ? Math.round(v.amount) : 0, k: sup.length, d: String(c.dateSigned || a.date || r.date).slice(0, 10), p: String(r.date).slice(0, 10), b: tidyBuyer(buyer), u: src === 'fts' ? 'https://www.find-tender.service.gov.uk/Notice/' + r.id : 'https://www.contractsfinder.service.gov.uk/Notice/' + String(r.id).slice(0, 36), pr: a.status === 'pending' ? 1 : 0 }); } } }
  return out; }
export function mergeAwards(prev, rows, keep = 5) { const by = {}; const cx = new Set(prev?.cx || []); for (const r of rows) if (r.cx) cx.add(r.o);
  const all = [...Object.entries(prev?.by || {}).flatMap(([o, l]) => l.map(x => ({ o, ...x }))), ...rows.filter(r => !r.cx)].sort((a, b) => (b.p || '').localeCompare(a.p || '') || a.pr - b.pr);
  for (const { o, ...x } of all) { const l = by[o] || (by[o] = []), k = x.t.toLowerCase().replace(/[^a-z]/g, '').slice(0, 60); if (l.length < keep && !l.some(y => y.t.toLowerCase().replace(/[^a-z]/g, '').slice(0, 60) === k)) l.push(x); }
  return { by, cx: [...cx].sort() }; }
async function awards(match, prev, days = 35, log = console.log) {
  const to = new Date(), from = new Date(to - days * 864e5), d = x => x.toISOString().slice(0, 10), rows = []; let n = 0, ok = 0;
  for (const [src, first] of [['fts', `https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages?limit=100&updatedFrom=${d(from)}T00:00:00&updatedTo=${d(to)}T00:00:00`], ['cf', `https://www.contractsfinder.service.gov.uk/Published/Notices/OCDS/Search?limit=100&stages=award&publishedFrom=${d(from)}T00:00:00Z&publishedTo=${d(to)}T00:00:00Z`]]) {
    try { for (let u = first, p = 0; u && p < 400; p++) { const j = await (await get(u, {}, 9)).json(); n += (j.releases || []).length; rows.push(...awardRows(j.releases || [], match, src)); u = (j.releases || []).length ? j.links?.next : null; } ok++; } catch (e) { log(src, 'award notices stopped early:', e.message); } }
  if (!ok) throw new Error('no award notices could be read'); log(`Awards: ${n} notices read, ${rows.length} for organisations on the map`); return mergeAwards(prev, rows); }

async function main() {
  const file = process.argv.slice(2).find(a => !a.startsWith('--')), out = (process.argv.find(a => a.startsWith('--write=')) || '--write=suppliers.json').slice(8);
  if (!file) { console.error('Usage: node fetch-suppliers.mjs data.json [--write=suppliers.json]'); process.exit(2); }
  const base = matcher(JSON.parse(fs.readFileSync(file, 'utf8')).nodes), named = new Map(), match = (n, side) => { const id = base(n, side); if (id) named.set(side + '  ' + id + '  <=  ' + n, 1); return id; }; let prev = {}; try { prev = JSON.parse(fs.readFileSync(out, 'utf8')); } catch { /* first run */ }
  const res = { generated: new Date().toISOString() }, links = []; let ok = 0;
  for (const [k, f, cur] of [['uk', uk, 'GBP'], ['us', us, 'USD']]) { try { const r = await f(match); res[k] = r.info; links.push(...r.links); ok++; } catch (e) { console.error(k, 'failed:', e.message, '(keeping what was saved)'); if (prev[k]) { res[k] = prev[k]; links.push(...(prev.links || []).filter(l => l.c === cur)); } } }
  const skip = process.argv.includes('--no-awards'); try { res.awards = skip ? prev.awards || { by: {}, cx: [] } : await awards(match, prev.awards); } catch (e) { console.error('awards failed:', e.message, '(keeping what was saved)'); res.awards = prev.awards || { by: {}, cx: [] }; }
  const nf = process.argv.find(a => a.startsWith('--names=')); if (nf) fs.writeFileSync(nf.slice(8), [...named.keys()].sort().join('\n') + '\n');
  if (!ok) { console.error('Neither source answered. Nothing was changed.'); process.exit(2); }
  res.links = links.sort((a, b) => a.c.localeCompare(b.c) || b.v - a.v); fs.writeFileSync(out, JSON.stringify(res) + '\n'); console.log(`${links.length} supplier links saved to ${out}, covering ${new Set(links.flatMap(l => [l.s, l.b])).size} organisations`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
