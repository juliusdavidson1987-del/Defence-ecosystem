#!/usr/bin/env python3
"""
The Defence Ecosystem: site icons
---------------------------------
Collects the icon each organisation publishes on its own website and packs them into sheets the page can load quickly.

    python3 scripts/fetch-logos.py data.json link-status.json --out=logos [--refresh] [--drop=host,host]

  logos/index.json   {"size":96,"cols":10,"sheets":N,"hosts":{"example.com":[sheet,position]}}
  logos/01.webp ...  sheets of 100 tiles

Sites that give no icon are looked up on Wikidata by their official website, and the logo comes from Wikimedia Commons.
Only new websites are read each time; icons already saved are kept. --refresh reads them all again.

Left out on purpose:
  * armed forces, ministries, NATO and other government bodies. Their badges and crests are protected and usually need
    permission, and using them could make the map look official. The page shows their national flag instead.
  * websites shared by many bodies (gov.uk, island.is) and directory pages, because that icon is not the organisation's own
  * default icons from website builders, spotted because unrelated sites share the same picture
Needs: pip install pillow cairosvg
"""
import concurrent.futures as cf, hashlib, io, json, os, re, ssl, sys, urllib.parse, urllib.request
from html import unescape
from PIL import Image, ImageOps

SIZE, COLS = 96, 10
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36', 'Accept': 'text/html,image/avif,image/webp,image/*,*/*;q=0.8'}
GOV = re.compile(r'(^|\.)(mil|gov|gob|gouv|govt|gub|gv|mod|int|army|navy)(\.|$)|(^|\.)(gov|mil)\.|police|(^|\.)(nato|europa|un)\.|bundeswehr|difesa|forsvar|forsvaret|puolustusvoimat|(^|\.)mil\.|army|navy|airforce|ministry|minister|parliament|royalnavy|island\.is|admin\.ch|public\.lu|bund\.de|kaitse|kam\.lt|mindef|armee|wojsko|armada|ejercito|marina\.|esercito|aeronautica|carabinieri|(^|\.)(gchq|mi5|sis|nsa|cia)\.', re.I)
SHARED = {'europedefencetech.com', 'linkedin.com', 'github.com', 'facebook.com', 'x.com', 'wikipedia.org', 'sam.gov', 'eventbrite.com', 'eventbrite.co.uk', 'crunchbase.com', 'dealroom.co', 'medium.com', 'notion.site', 'google.com'}
URL = re.compile(r'\b(?:[a-z0-9-]+\.)+(?:brussels|capital|systems|technology|solutions|ventures|partners|[a-z]{2,6})(?:/[^\s·,)]*)?', re.I)
bare = lambda h: re.sub(r'^www\.', '', h.lower())

def get(url, cap=1_500_000, t=14):
    r = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=t)
    return r.read(cap), r.geturl(), r.headers.get('content-type', '')

def attrs(tag): return {k.lower(): unescape(v1 or v2 or v3) for k, v1, v2, v3 in re.findall(r'([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s>]+))', tag)}

def candidates(html, base):
    out = []
    for tag in re.findall(r'<link\b[^>]*>', html, re.I):
        a = attrs(tag); rel = a.get('rel', '').lower(); href = a.get('href')
        if not href or 'icon' not in rel or 'mask' in rel: continue
        s = max([int(x) for x in re.findall(r'(\d+)x\d+', a.get('sizes', ''))] or [0]); svg = '.svg' in href.lower() or 'svg' in a.get('type', '')
        score = (400 if 'apple' in rel else 0) + (s or (180 if 'apple' in rel else 40)) + (350 if svg else 0)
        out.append((score, href if href.startswith('data:') else urllib.parse.urljoin(base, href)))
    out.append((10, urllib.parse.urljoin(base, '/apple-touch-icon.png'))); out.append((5, urllib.parse.urljoin(base, '/favicon.ico')))
    return [u for _, u in sorted(set(out), key=lambda x: -x[0])][:6]

def picture(raw, ctype, url):
    if raw[:200].lstrip()[:5].lower() in (b'<?xml', b'<svg ', b'<svg\n') or 'svg' in ctype or raw[:400].find(b'<svg') >= 0:
        import cairosvg; raw = cairosvg.svg2png(bytestring=raw, output_width=192, output_height=192)
    im = Image.open(io.BytesIO(raw))
    if im.format == 'ICO': im.size = max(im.info.get('sizes', {im.size}))
    if max(im.size) > 9000: raise ValueError('too large')
    im.load(); im = im.convert('RGBA'); im.thumbnail((512, 512), Image.LANCZOS); return im

def tile(im):
    """trim the empty edge, then sit it on a light or dark square so that it shows up in every theme"""
    a = im.getchannel('A'); box = a.point(lambda v: 255 if v > 16 else 0).getbbox()
    if not box: return None
    w, h = im.size; clear = sum(a.histogram()[:128]) / (w * h); solid = clear < .04
    if solid:
        ed = [im.getpixel(p) for i in range(0, 40) for p in ((i * (w - 1) // 39, h // 12), (i * (w - 1) // 39, h - 1 - h // 12), (w // 12, i * (h - 1) // 39), (w - 1 - w // 12, i * (h - 1) // 39))]; ed = sorted((e[:3] for e in ed if e[3] > 200), key=sum) or [(255, 255, 255)]
        side = max(w, h); bg = Image.new('RGBA', (side, side), ed[len(ed) // 2] + (255,)); bg.alpha_composite(im, ((side - w) // 2, (side - h) // 2)); return bg.resize((SIZE, SIZE), Image.LANCZOS).convert('RGB')
    im = im.crop(box); sm = im.resize((32, 32)); px = [p for p in (sm.getpixel((x, y)) for x in range(32) for y in range(32)) if p[3] > 128]
    if not px: return None
    lum = sum(.299 * p[0] + .587 * p[1] + .114 * p[2] for p in px) / len(px)
    bg = Image.new('RGB', (SIZE, SIZE), (16, 28, 50) if lum > 200 else (255, 255, 255)); inner = SIZE - 14; im = ImageOps.contain(im, (inner, inner), Image.LANCZOS)
    bg.paste(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2), im); return bg

def one(host, page):
    base = 'https://' + page
    for u in ('https://' + page, 'https://www.' + bare(host), 'http://' + page):
        try: raw, base, _ = get(u); html = raw.decode('utf8', 'ignore'); break
        except Exception: html = None
    if html is None: return host, None, 'no answer'
    why = 'no icon'
    for u in candidates(html, base):
        try:
            if u.startswith('data:'):
                import base64; head, _, b = u.partition(','); raw = base64.b64decode(b) if 'base64' in head else urllib.parse.unquote_to_bytes(b); ct = head
            else: raw, _, ct = get(u, t=10)
            if 'text/html' in ct: continue
            im = picture(raw, ct, u)
            if min(im.size) < 32: why = 'too small'; continue
            t = tile(im)
            if t and len(t.resize((24, 24)).getcolors(600) or range(99)) > 1: return host, t, ''
        except Exception as e: why = type(e).__name__
    return host, None, why

def commons(hosts):
    """for sites that gave no icon: the logo Wikidata records for the organisation with that official website, from Wikimedia Commons (one at a time, slowly, at a standard size, as they ask)"""
    ua = {'User-Agent': 'defence-ecosystem logos (github.com/juliusdavidson1987-del/Defence-ecosystem)', 'Accept': 'application/sparql-results+json'}; found = {}
    for i in range(0, len(hosts), 25):
        v = ' '.join(f'<{p}://{w}{h}{t}>' for h in hosts[i:i + 25] for p in ('https', 'http') for w in ('www.', '') for t in ('/', ''))
        q = 'SELECT ?w ?l WHERE { VALUES ?w { ' + v + ' } ?i wdt:P856 ?w ; wdt:P154 ?l }'
        try: d = json.load(urllib.request.urlopen(urllib.request.Request('https://query.wikidata.org/sparql', urllib.parse.urlencode({'query': q}).encode(), ua), timeout=70))
        except Exception as e: print('  Wikidata:', e, len(v)); import time; time.sleep(20); continue
        for b in d['results']['bindings']: found.setdefault(bare(urllib.parse.urlsplit(b['w']['value']).netloc), b['l']['value'].replace('http://', 'https://'))
    refused = [0]
    def pic(x):
        h, u = x
        import time
        if refused[0] >= 3: return h, None      # Commons is asking us to stop, so leave the rest for next month
        for wait in (12, 90):
            time.sleep(wait)
            try: raw = urllib.request.urlopen(urllib.request.Request(u + '?width=330', headers={'User-Agent': ua['User-Agent']}), timeout=30).read(4_000_000); break
            except Exception as e: raw = b''; err = e
        if not raw: print('  Commons:', h, err); refused[0] += 1; return h, None
        refused[0] = 0
        try:
            im = picture(raw, '', u); b = im.getchannel('A').point(lambda v: 255 if v > 16 else 0).getbbox()
            if not b or (b[2] - b[0]) / max(1, b[3] - b[1]) > 9: return h, None
            return h, tile(im)
        except Exception as e: print('  Commons:', h, type(e).__name__, e); return h, None
    with cf.ThreadPoolExecutor(1) as ex: return {h: t for h, t in ex.map(pic, found.items()) if t}

def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]; opt = dict((a[2:].split('=', 1) + [''])[:2] for a in sys.argv[1:] if a.startswith('--'))
    out = opt.get('out', 'logos'); os.makedirs(out, exist_ok=True); drop = {bare(h) for h in opt.get('drop', '').split(',') if h}
    df = os.path.join(out, 'leave-out.txt')
    if os.path.exists(df): drop |= {bare(l.split('#')[0].strip()) for l in open(df, encoding='utf-8') if l.split('#')[0].strip()}
    nodes = json.load(open(args[0], encoding='utf-8'))['nodes']; links = json.load(open(args[1], encoding='utf-8'))['links'] if len(args) > 1 else {}
    want = {}; more = {}
    for n in nodes:
        m = URL.search(re.sub(r'^https?://', '', n.get('entry') or ''))
        if not m or n['id'].startswith('sub-') and not links: continue
        page = m.group(0).rstrip('/.'); host = bare(page.split('/')[0]); st = links.get(re.sub(r'^[^/]+', lambda x: x.group(0).lower(), page))
        if GOV.search(host) or host in drop or any(host == s or host.endswith('.' + s) for s in SHARED): continue
        if links and not (st and st.get('ok')):
            if st and st.get('result') == 'blocked': more[host] = page      # a real site that refuses programs: try Commons only
            continue
        want.setdefault(host, page if '/' not in page else page.split('/')[0])
    idx = os.path.join(out, 'index.json'); hosts = {}; per = COLS * COLS
    if os.path.exists(idx) and 'refresh' not in opt: hosts = {h: v for h, v in json.load(open(idx))['hosts'].items() if h in want or h in more}
    have = hosts
    todo = [] if 'commons-only' in opt else [h for h in want if 'refresh' in opt or h not in have]; new = {}; why = {}
    with cf.ThreadPoolExecutor(int(opt.get('threads') or 24)) as ex:
        for h, t, w in ex.map(lambda h: one(h, want[h]), todo):
            if t: new[h] = t
            else: why[w] = why.get(w, 0) + 1
    seen = {}
    for h, t in new.items(): seen.setdefault(hashlib.md5(t.resize((16, 16)).quantize(16).convert('RGB').tobytes()).hexdigest(), []).append(h)
    generic = {h for l in seen.values() if len(l) >= 3 and len({x.split('.')[-2] for x in l}) >= 3 for h in l}
    for h in generic: new.pop(h)
    only = set(opt.get('commons', '').split(',')) - {''}; extra = {} if 'no-commons' in opt else commons([h for h in list(want) + list(more) if h not in new and h not in hosts and h not in generic and (not only or h in only)]); new.update(extra); want.update({h: more[h] for h in extra if h in more})
    # icons already saved keep their place, so only the sheets that gain one are written again
    last = max([(s - 1) * per + p for s, p in hosts.values()] or [-1]); add = {}
    for i, h in enumerate([h for h in want if h in new], last + 1): hosts[h] = [i // per + 1, i % per]; add.setdefault(i // per + 1, []).append(h)
    for s, hs in add.items():
        f = os.path.join(out, f'{s:02d}.webp'); rows = max(hosts[h][1] for h in hs) // COLS + 1; im = Image.new('RGB', (COLS * SIZE, rows * SIZE), (255, 255, 255))
        if os.path.exists(f) and s * per > last + 1 > (s - 1) * per: im.paste(Image.open(f).convert('RGB'), (0, 0))
        for h in hs: p = hosts[h][1]; im.paste(new[h], (p % COLS * SIZE, p // COLS * SIZE))
        im.save(f, quality=84, method=6)
    json.dump({'size': SIZE, 'cols': COLS, 'sheets': max([v[0] for v in hosts.values()] or [0]), 'hosts': hosts}, open(idx, 'w'), separators=(',', ':'))
    print(f'{len(want)} websites to show, {len(todo)} read now, {len(new)} new icons ({len(extra)} from Wikimedia Commons), {len(hosts)} icons in all. Not found: {why}. Default icons left out: {len(generic)}')
if __name__ == '__main__': main()
