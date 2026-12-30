# etapa F: índice da busca: ruas com bairro e cidade, lugares com nome e números das casas
import pickle, sys, os, time, collections, math, re, unicodedata
import numpy as np, shapely
from shapely import STRtree
from comum_mapa import *
B, SAI = sys.argv[1], sys.argv[2]; t0 = time.time(); diz = lambda *a: print(round(time.time() - t0, 1), *a, flush=True)
LAT0, LON0 = -23.6, -46.65; f = math.radians(LAT0); MY = 111132.954 - 559.822 * math.cos(2 * f) + 1.175 * math.cos(4 * f); MX = 111412.84 * math.cos(f) - 93.5 * math.cos(3 * f) + 0.118 * math.cos(5 * f)
E7 = lambda x, y: ((x / 1e7 - LON0) * MX, (y / 1e7 - LAT0) * MY)
G = pickle.load(open(B + '/e_grafo.pkl', 'rb')); xy = G['xy']; nomes = G['nomes']; R = G['R']; diz('malha')
ab = np.array([(a, b, k) for a, b, k, q in G['E']]); cl = np.array([r['c'] + (1 if r['lig'] else 0) + (6 if r['priv'] else 0) for r in R])[ab[:, 2]]; ind = {n: i for i, n in enumerate(nomes)}; ne = np.array([ind.get(r['nome'].replace('\n', ' ').strip(), 0) for r in R])[ab[:, 2]]
mx = (xy[ab[:, 0]] + xy[ab[:, 1]]) / 2; comp = np.hypot(*(xy[ab[:, 0]] - xy[ab[:, 1]]).T)
# cidades e bairros
cid = pickle.load(open(B + '/cidades.pkl', 'rb')); cn = [c[0] for c in cid]; cg = [shapely.transform(shapely.from_wkb(c[1]), lambda p: np.stack([(p[:, 0] - LON0) * MX, (p[:, 1] - LAT0) * MY], 1)).simplify(8) for c in cid]; ct = STRtree(cg); diz('cidades', len(cn))
pontos = pickle.load(open(B + '/a_pontos.pkl', 'rb')); br = [(t['name'], x, y) for i, t, x, y in pontos if t.get('place') in ('suburb', 'quarter', 'neighbourhood', 'district') and t.get('name')]; bt = STRtree(shapely.points([(x, y) for _, x, y in br]))
def onde(p):
    """bairro mais perto e cidade de cada ponto"""
    g = shapely.points(p); c = np.full(len(p), -1); i, j = ct.query(g, predicate='within'); c[i] = j; v = np.full(len(p), -1); (i, j), d = bt.query_nearest(g, max_distance=2600, return_distance=True, all_matches=False); v[i] = j; return v, c
lug = {'': 0}; ltx = ['']
def lugar(s):
    s = ' '.join(s.split())  # há endereço com quebra de linha no meio, e ela empurraria todos os nomes seguintes
    if s not in lug: lug[s] = len(ltx); ltx.append(s)
    return lug[s]
# ruas: um registro por trecho contínuo com o mesmo nome
RUA = []; o = np.argsort(ne, kind='stable'); ini = np.searchsorted(ne[o], np.arange(len(nomes) + 1)); grupo = np.full(len(ab), -1)
for n in range(1, len(nomes)):
    e = o[ini[n]:ini[n + 1]]
    if not len(e): continue
    cel = np.floor(mx[e] / 320).astype(int); m = {}; 
    for q, c in zip(e.tolist(), map(tuple, cel.tolist())): m.setdefault(c, []).append(q)
    while m:
        c, l = m.popitem(); fila = [c]; tudo = list(l)
        while fila:
            a, b = fila.pop()
            for da in (-1, 0, 1):
                for db in (-1, 0, 1):
                    if (a + da, b + db) in m: tudo += m.pop((a + da, b + db)); fila.append((a + da, b + db))
        t = np.array(tudo); w = comp[t] + 1; cen = (mx[t] * w[:, None]).sum(0) / w.sum(); i = t[np.argmin(np.hypot(*(mx[t] - cen).T))]; grupo[t] = len(RUA); RUA.append((n, *mx[i], int(cl[t].min()), float(w.sum()), i))
diz('ruas', len(RUA)); rp = np.array([r[1:3] for r in RUA]); rb, rc = onde(rp)
# lugares
BAIRRO = {'city': 390, 'town': 330, 'suburb': 200, 'district': 200, 'quarter': 120, 'village': 90, 'neighbourhood': 60, 'hamlet': 30}
plano = lambda s: re.sub(r'[^a-z0-9]+', ' ', unicodedata.normalize('NFD', s.lower()).encode('ascii', 'ignore').decode()).strip()
def apelidos(t, n):
    """outros nomes pelos quais a pessoa pode procurar (MASP, USP), só os que dizem algo novo"""
    r = []; visto = ' ' + plano(n) + ' '
    for k in ('short_name', 'alt_name', 'loc_name', 'official_name'):
        for a in (t.get(k) or '').split(';'):
            a = ' '.join(a.split())
            if a and len(a) < 70 and (plano(a) != plano(n) if k == 'short_name' else ' ' + plano(a) + ' ' not in visto): r.append(a); visto += '| ' + plano(a) + ' '
    return ''.join('\t' + a for a in r[:3])
CAT = [('shopping', lambda t: t.get('shop') in ('mall', 'department_store')), ('hospital', lambda t: t.get('amenity') == 'hospital'), ('estacao', lambda t: t.get('railway') in ('station', 'halt') or t.get('amenity') == 'bus_station'), ('aeroporto', lambda t: t.get('aeroway') in ('aerodrome', 'terminal')),
       ('parque', lambda t: t.get('leisure') in ('park', 'nature_reserve', 'garden') ), ('estadio', lambda t: t.get('leisure') in ('stadium', 'sports_centre')), ('museu', lambda t: t.get('tourism') in ('museum', 'gallery', 'attraction', 'zoo', 'theme_park', 'viewpoint', 'aquarium') or t.get('amenity') in ('theatre', 'cinema', 'arts_centre', 'events_venue', 'library', 'conference_centre')),
       ('ensino', lambda t: t.get('amenity') in ('university', 'college', 'school', 'kindergarten')), ('posto', lambda t: t.get('amenity') == 'fuel'), ('mercado', lambda t: t.get('shop') in ('supermarket', 'wholesale') or t.get('amenity') == 'marketplace'), ('hotel', lambda t: t.get('tourism') in ('hotel', 'motel', 'hostel')),
       ('igreja', lambda t: t.get('amenity') == 'place_of_worship'), ('comida', lambda t: t.get('amenity') in ('restaurant', 'fast_food', 'cafe', 'bar', 'pub', 'ice_cream') or t.get('shop') == 'bakery'), ('saude', lambda t: t.get('amenity') in ('clinic', 'pharmacy', 'doctors', 'dentist', 'veterinary')),
       ('servico', lambda t: t.get('amenity') in ('police', 'townhall', 'courthouse', 'embassy', 'post_office', 'bank', 'fire_station', 'public_building', 'community_centre', 'parking')), ('loja', lambda t: 'shop' in t), ('lugar', lambda t: t.get('landuse') in ('cemetery', 'residential', 'industrial', 'commercial', 'retail') or 'historic' in t or t.get('place') == 'square' or 'office' in t), ('predio', lambda t: 'building' in t), ('bairro', lambda t: t.get('place') in BAIRRO)]
cat = lambda t: next((i for i, (n, r) in enumerate(CAT) if r(t)), None); P = []; num = []
def novo(t, x, y, peso=0):
    if 'addr:housenumber' in t: num.append((t.get('addr:street'), t['addr:housenumber'], x, y))
    n = t.get('name')
    if not n or 'highway' in t or t.get('disused') == 'yes': return
    c = cat(t)
    if c is None: return
    if t.get('aeroway') == 'aerodrome' and (t.get('short_name') or '').startswith('Aeroporto'):
        # "Aeroporto de Guarulhos" na tela; o nome comprido e a sigla continuam servindo para procurar
        t = {**t, 'name': t['short_name'], 'short_name': '', 'alt_name': n + ';' + t.get('iata', ''), 'official_name': ''}; n = t['name']
    n = ' '.join(n.split()); peso = BAIRRO[t['place']] if CAT[c][0] == 'bairro' else peso
    # quem está na Wikipédia costuma ser o que a pessoa procura: soma 400 ao tamanho
    P.append((c, n + apelidos(t, n), x, y, t.get('addr:street') or '', re.sub(r'[^0-9]', '', t.get('addr:housenumber') or '')[:6], min(399, peso) + (400 if 'wikidata' in t or 'wikipedia' in t else 0)))
for i, t, x, y in pontos: novo(t, x, y)
del pontos; diz('nós', len(P)); cam = pickle.load(open(B + '/cam.pkl', 'rb')); ids_c = {}
rel, soltos = pickle.load(open(B + '/rel.pkl', 'rb')); quer = {}
for i, t, m in rel:
    if t.get('type') == 'multipolygon' and t.get('name') and cat(t) is not None:
        for x in m:
            if x[0] == 'w' and x[2] != 'inner': quer.setdefault(x[1], []).append(i)
cx = collections.defaultdict(list)
for i, t, ids, a in cam:
    if i in quer or 'name' in t or 'addr:housenumber' in t:
        p = np.frombuffer(a, dtype=np.int32).reshape(-1, 2)
        if i in quer: [cx[r].append(p) for r in quer[i]]
        if 'name' in t or 'addr:housenumber' in t: q = p.min(0) / 2 + p.max(0) / 2; d = p.max(0) - p.min(0); novo(t, *E7(*q), float(np.hypot(*d) / 1e7 * 1e5))
for i, (t, ids, a) in soltos.items():
    if i in quer: p = np.frombuffer(a, dtype=np.int32).reshape(-1, 2); [cx[r].append(p) for r in quer[i]]
for i, t, m in rel:
    if i in cx: p = np.vstack(cx[i]); q = p.min(0) / 2 + p.max(0) / 2; d = p.max(0) - p.min(0); novo(t, *E7(*q), float(np.hypot(*d) / 1e7 * 1e5))
del cam, rel, soltos; diz('lugares', len(P), 'números', len(num))
lim = np.array([(p[2], p[3]) for p in P]); dentro = (lim[:, 0] > xy[:, 0].min()) & (lim[:, 0] < xy[:, 0].max()) & (lim[:, 1] > xy[:, 1].min()) & (lim[:, 1] < xy[:, 1].max()); P = [p for p, d in zip(P, dentro) if d]
# o mesmo lugar às vezes está no mapa duas vezes (ponto e terreno): fica o maior
P.sort(key=lambda p: -p[6]); vis = collections.defaultdict(list); S = []
for p in P:
    k = p[1].split('\t')[0].lower()
    if any(abs(p[2] - a) + abs(p[3] - b) < 260 for a, b in vis[k]): continue
    vis[k].append((p[2], p[3])); S.append(p)
# o ponto de um aeroporto cai no meio das pistas: quem vai até lá quer o terminal (o maior), e não a rua dos fundos
aer = next(i for i, (n, r) in enumerate(CAT) if n == 'aeroporto'); ter = [p for p in S if p[0] == aer and 'terminal' in p[1].lower()]
for k, p in enumerate(S):
    if p[0] != aer or not p[1].lower().startswith('aeroporto') or 'terminal' in p[1].lower(): continue
    l = [t for t in ter if np.hypot(t[2] - p[2], t[3] - p[3]) < 3500]
    if l: t = max(l, key=lambda t: t[6] % 400); S[k] = (p[0], p[1], t[2], t[3], '', '', p[6]); diz(p[1].split('\t')[0], '->', t[1].split('\t')[0])
P = S; pp = np.array([(p[2], p[3]) for p in P]); pb, pc = onde(pp); diz('sem repetir', len(P), collections.Counter(CAT[p[0]][0] for p in P))
pickle.dump(([c[0] for c in CAT], [(p[0], p[1].split('\t')[0], p[2], p[3], p[6]) for p in P]), open(B + '/f_lugares.novo', 'wb'), 5); os.replace(B + '/f_lugares.novo', B + '/f_lugares.pkl')   # os nomes que o mapa mostra
# números: acha a rua de mesmo nome mais perto
num += [(r, n, *E7(a, b)) for r, n, a, b in pickle.load(open(B + '/numeros.pkl', 'rb'))]
simp = lambda s: re.sub(r'[^a-z0-9 ]', '', unicodedata.normalize('NFD', s.lower()).encode('ascii', 'ignore').decode()); pornome = collections.defaultdict(list)
for i, r in enumerate(RUA): pornome[simp(nomes[r[0]])].append(i)
porrua = collections.defaultdict(list)
for e, g in enumerate(grupo.tolist()):
    if g >= 0: porrua[g].append(e)
NUM = collections.defaultdict(dict); semrua = 0
for r, n, x, y in num:
    m = re.match(r'\s*(\d{1,5})', n or '')
    if not r or not m or not int(m[1]): continue
    ac = pornome.get(simp(r))
    if not ac: semrua += 1; continue
    ac = sorted(ac, key=lambda i: np.hypot(rp[i, 0] - x, rp[i, 1] - y))[:4]; me = None
    for i in ac:
        d = np.hypot(mx[porrua[i], 0] - x, mx[porrua[i], 1] - y).min()
        if d < 260 and (me is None or d < me[0]): me = (d, i)
    if me: NUM[me[1]].setdefault(int(m[1]), (x, y))
diz('ruas com número', len(NUM), 'números', sum(len(v) for v in NUM.values()), 'sem rua', semrua)
V = [[1, len(RUA), len(P), len(CAT)]]; ant = np.zeros(4, np.int64); q = np.array([[r[0], round(r[1] / 4), round(r[2] / 4), r[5]] for r in RUA], dtype=np.int64)
bl = np.array([lugar(br[i][0]) if i >= 0 else 0 for i in rb]); cl_ = np.array([lugar(cn[i]) if i >= 0 else 0 for i in rc])
V.append(np.c_[np.diff(np.vstack([ant[:1][None], q[:, :1]]), axis=0), q[:, 1:], bl, cl_, [min(12, r[3]) for r in RUA], [min(2000, round(r[4] / 50)) for r in RUA]].astype(np.int64).ravel())
L = []; t2 = []
for k, p in enumerate(P):
    b = pb[k]; c = pc[k]; L.append((p[0], round(p[2] / 4), round(p[3] / 4), lugar(br[b][0]) if b >= 0 else 0, lugar(cn[c]) if c >= 0 else 0, min(799, round(p[6])), lugar(p[4]) if p[4] else 0, int(p[5] or 0))); t2.append(p[1])
V.append(np.array(L, dtype=np.int64).ravel()); V.append([len(NUM)]); a = 0
for i in sorted(NUM): d = sorted((n, round(x / 4), round(y / 4)) for n, (x, y) in NUM[i].items()); m = np.array(d, dtype=np.int64); V.append([i - a, len(m)]); V.append(np.diff(np.vstack([[0, 0, 0], m]), axis=0).ravel()); a = i
assert not any('\n' in x for x in ltx + t2)
b = varint(np.concatenate([np.asarray(v, dtype=np.int64).ravel() for v in V])); txt = ('\n'.join(ltx) + '\n\n' + '\n'.join(t2)).encode(); open(SAI + '/busca.bin', 'wb').write(np.array([len(b), len(txt), len(ltx)], '<u4').tobytes() + b + txt); diz('busca.bin', round((len(b) + len(txt)) / 1e6, 2), 'MB'); print([c[0] for c in CAT])
