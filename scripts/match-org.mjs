/**
 * The Defence Ecosystem — match a company name in a public record to an organisation on the map
 * ---------------------------------------------------------------------------------------------
 * Only two kinds of match are allowed, so that no link is a guess:
 *   1. the name is the same once "Limited", "plc", "UK" and similar are taken off
 *   2. the name is in ALIASES below, a list checked by hand (legal names, divisions, former names)
 * Add a line to ALIASES when the monthly run lists a supplier that is on the map under another name.
 */
export const ALIASES = [
  // ---- UK
  [/^bae systems surface ships/, 'bae_ships'], [/^bae systems (marine|maritime submarines)/, 'bae_subs'], [/^bae systems (applied intelligence|digital intelligence)/, 'bae_di'], [/^bae systems (gcs international|global combat systems)/, 'bae_land'], [/^bae systems (operations|plc|limited|integrated system technologies|insyte)/, 'bae'], [/^bae systems$/, 'bae'],
  [/^awe (plc|ltd|limited|nuclear)/, 'awe'], [/^babcock (land|training|vehicle engineering|support services|dsg)/, 'bab_land'], [/^(babcock (marine|clyde)|devonport royal dockyard|rosyth royal dockyard)/, 'bab_marine'], [/^babcock (aerospace|mission critical)/, 'bab_aviation'], [/^babcock (integrated technology|communications|international)/, 'babcock'],
  [/^(occar\b|organisation for joint armaments? co ?operation)/, 'occar'], [/^rolls royce (plc|ltd|limited)/, 'rr'], [/^rolls royce (solutions|power systems)/, 'rr_powersystems'], [/^rolls royce submarines/, 'rrsub'],
  [/^rheinmetall (man military|waffe|electronics|landsysteme|air defence|weapon|defence uk)/, 'rheinmetall'], [/^safran (helicopter engines|electronics|landing|aircraft|nacelles)/, 'fr_safran'], [/^roke manor/, 'roke'], [/^cgi (it )?/, 'cgi'], [/^l ?3 ?harris/, 'us_l3harris'],
  [/^airbus defence and space (limited|ltd)/, 'airbusds'], [/^airbus defence and space s ?a ?u/, 'es_airbusES'], [/^raytheon systems (limited|ltd)/, 'raytheonuk'], [/^rowden technologies/, 'rowden'], [/^saab (ab|uk|seaeye|dynamics|kockums|surveillance|technologies)/, 'saab_grp'], [/^marshall (land systems|of cambridge|aerospace|adg)/, 'marshall'],
  [/^rafael advanced/, 'il_rafael'], [/^knds (defence uk|uk)/, 'kmw'], [/^knds deutschland/, 'de_knds'], [/^knds france/, 'fr_knds'], [/^lockheed martin uk/, 'lmuk'], [/^gcap international government/, 'gcap'], [/^ultra (sonar|electronics|maritime|intelligence|precision|communications|pcs)/, 'ultra'],
  [/^cybexer/, 'ee_estoniacybexertechnolo'], [/^cae uk/, 'ca_cae'], [/^qinetiq (training|target|limited)/, 'qinetiq'], [/^callen lenz/, 'callenlenz'], [/^smiths detection/, 'smithsdetection'], [/^improbable/, 'improbable'], [/^plextek/, 'plextek'], [/^imperial college/, 'imperial'], [/^fujitsu (services|uk)/, 'jp_fujitsu'], [/^rand europe/, 'rand'],
  [/^indra sistemas/, 'es_indra'], [/^hii /, 'us_hii'], [/^damen /, 'nl_damen'], [/^leidos (innovations uk|europe|supply|uk)/, 'leidosuk'], [/^nato support and procurement/, 'nspa'], [/^nato communications and information/, 'ncia'], [/^teledyne (uk|e2v)/, 'teledynee2v'], [/^teledyne gavia/, 'is_teledynegaviateledynem'],
  [/^cranfield (university|management|aerospace)/, 'cranfield'], [/^bertin exensor/, 'fr_francebertintechnologi'], [/^oshkosh/, 'us_usoshkoshdefense'], [/^systematic software/, 'systematic'], [/^sierra nevada corp/, 'us_snc'], [/^faculty science/, 'faculty'], [/^hadean/, 'hadean'], [/^nammo /, 'no_nammo'], [/^milrem/, 'ee_milrem'], [/^mbda france/, 'fr_mbda'], [/^mbda uk/, 'mbda'], [/^jacobs /, 'jacobs'], [/^chemring /, 'chemring'],
  [/^ucl (consultants|business)/, 'ucl'], [/^plexal/, 'plexal'], [/^avon (polymer|protection|rubber)/, 'avonprotection'], [/^systems engineering and assessment/, 'sea'], [/^kellogg brown and root/, 'kbr'], [/^navantia/, 'es_navantia'], [/^elbit systems/, 'il_elbit'], [/^anduril industries uk/, 'anduril'], [/^leonardo (uk|mw|helicopters)/, 'leonardo'], [/^thales uk/, 'thales'], [/^thales alenia space/, 'thales_space'], [/^palantir technologies uk/, 'palantir'], [/^telespazio/, 'it_italytelespazio'],
  [/^caci (limited|ltd)/, 'us_caci'], [/^airbus military/, 'es_airbusES'], [/^rheinmetall bae systems/, 'rbsl'], [/^boeing (defence uk|uk)/, 'boeinguk'], [/^general dynamics (united kingdom|uk)/, 'gduk'], [/^northrop grumman/, 'noc'], [/^babcock land/, 'bab_land'], [/^bohemia interactive/, 'au_australiabohemiaintera'], [/^heckler/, 'de_hk'],
  [/^vivo defence/, 'vivodefence'], [/^aspire defence/, 'aspiredefence'], [/^mitie\b/, 'mitiedefence'], [/^landmarc support/, 'landmarc'], [/^amey (defence|community)/, 'ameydefence'], [/^pinnacle housing/, 'pinnaclefamilies'], [/^sheffield forgemasters/, 'forgemasters'], [/^foreland shipping/, 'forelandshipping'], [/^general atomics aeronautical/, 'us_gaasi'], [/^pa consulting/, 'paconsulting'], [/^capgemini/, 'capgemini'], [/^(british telecommunications|bt plc|bt global services)/, 'btdefence'], [/^(fr aviation|draken europe)/, 'draken'], [/^uk docks/, 'ukdocks'], [/^securecloud/, 'securecloudplus'], [/^qioptiq/, 'qioptiq'], [/^instro precision/, 'instro'], [/^thermoteknix/, 'thermoteknix'], [/^horstman/, 'horstman'], [/^actica consulting/, 'actica'], [/^c3ia/, 'c3ia'],
  [/^(atlas elektronik uk|tkms atlas uk)/, 'atlas'], [/^supacat/, 'supacat'], [/^sonardyne/, 'sonardyne'], [/^fmv test/, 'se_fmv'],
  // ---- US
  [/^lockheed martin (corporation|corp)/, 'lmt'], [/^electric boat/, 'gd_electricboat'], [/^raytheon company/, 'rtx_raytheon'], [/^(rtx corporation|raytheon technologies|united technologies)/, 'rtx'], [/^(the )?boeing company/, 'boeing_def'], [/^general dynamics (land systems)/, 'gd_landsystems'], [/^general dynamics mission/, 'gd_mission'], [/^general dynamics (information technology|it)/, 'gd_git'], [/^general dynamics corp/, 'gd'],
  [/^huntington ingalls|^newport news shipbuilding/, 'us_hii'], [/^bae systems information and electronic/, 'bae_es'], [/^bae systems (land and armaments|technology solutions|inc|norfolk|san diego|jacksonville|space and mission)/, 'bae'], [/^rand corp/, 'pol_rand'], [/^govini/, 'govini'], [/^booz allen/, 'us_booz'], [/^science applications international/, 'us_saic'], [/^(massachusetts institute of technology)/, 'lincoln'], [/^(the )?johns hopkins university applied/, 'jhuapl'], [/^(the )?mitre corp/, 'mitre'], [/^(the )?aerospace corporation/, 'aerospace'], [/^institute for defense analyses/, 'ida'], [/^palantir (usg|technologies)/, 'palantir_us'], [/^leidos/, 'us_leidos'], [/^anduril industries/, 'anduril_us'], [/^shield ai/, 'shieldai'], [/^caci/, 'us_caci'], [/^oshkosh defense/, 'us_usoshkoshdefense'],
];
/* the same words, a different body: never match these */
export const NOT = [/^university of (portsmouth|york)\b/, /^(the )?university of york/, /^lockheed martin (corporation|canada)/, /^cabinet office/, /^home office/, /^uk space agency/, /^us department|^united states government/, /^kaitseliit/, /^pearson education/, /^act financial/, /^polaris childrens/, /^project ff/, /^uk research/, /^nec software/, /^occam group/, /^aei\b/, /pension scheme/, /^air company/, /^cgi federal/, /^draken international/, /^aerostar/, /^marshall comm/, /^the forge|^forge (company|group)/, /^beyond vision/];

const asc = s => String(s || '').replace(/ø/g, 'o').replace(/Ø/g, 'O').replace(/ł/g, 'l').replace(/&/g, ' and ').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
export const norm = s => asc(s).toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/^the /, '');
const LEGAL = /\b(limited|ltd|plc|llp|lp|llc|l l c|inc|incorporated|corp|corporation|company|co|gmbh|ag|ab|as|asa|oy|bv|b v|nv|n v|sa|s a|sas|srl|s r l|spa|s p a|pty|holdings?|uk|u k|gb|great britain|united kingdom|europe|international|group|the|usa|u s a)\b/g;
export const key = s => norm(String(s).replace(/\b(t\/a|trading as)\b.*/i, '')).replace(LEGAL, ' ').replace(/\s+/g, '');

function labelNames(label) {
  const l = String(label).replace(/^[^—]{2,24} — /, ''), out = new Set([l.replace(/\s*\([^)]*\)/g, '')]);
  for (const [, p] of l.matchAll(/\(([^)]+)\)/g)) if (/^(formerly|now)\s/i.test(p)) out.add(p.replace(/^(formerly|now)\s+/i, ''));
  return out;
}
/* nodes from data.json -> a function: (supplier name, 'uk' | 'us') => organisation id or null */
export function matcher(nodes) {
  const ids = new Set(nodes.map(n => n.id)), by = new Map();
  const home = n => { const g = n.tags?.g, m = n.id.match(/^([a-z]{2})_/); return m && m[1] !== 'uk' ? m[1] : g || 'uk'; };
  for (const n of nodes) { if (!n.entry || (n.tags?.w || []).join() === 'govmil' || n.id.startsWith('ev_') || n.id.startsWith('md_') && n.id !== 'md_janes') continue; for (const nm of labelNames(n.label)) { const k = key(nm); if (k.length < 3) continue; if (!by.has(k)) by.set(k, []); if (!by.get(k).some(x => x.id === n.id)) by.get(k).push({ id: n.id, g: home(n) }); } }
  const seen = new Map();
  return (name, side) => { const c = side + '|' + name; if (seen.has(c)) return seen.get(c); const n = norm(name); let id = null;
    if (!NOT.some(r => r.test(n)) || side === 'us' && /^lockheed martin corp/.test(n)) {
      const a = ALIASES.find(([r, to]) => r.test(n) && ids.has(to)); if (a) id = a[1];
      else { const l = by.get(key(name)) || []; const same = l.filter(x => x.g === side); if (same.length === 1) id = same[0].id; else if (l.length === 1) id = l[0].id; } }
    seen.set(c, id); return id; };
}
