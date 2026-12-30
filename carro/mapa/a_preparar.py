# etapa A: lê o recorte bruto, projeta para metros e separa ruas, prédios, áreas, trilhos e pontos
import pickle, sys, time, math, collections
import numpy as np
t0 = time.time()
diz = lambda *a: print(round(time.time() - t0, 1), *a, flush=True)
B = sys.argv[1]
LAT0, LON0 = -23.6, -46.65
f = math.radians(LAT0)
MY = 111132.954 - 559.822 * math.cos(2 * f) + 1.175 * math.cos(4 * f)
MX = 111412.84 * math.cos(f) - 93.5 * math.cos(3 * f) + 0.118 * math.cos(5 * f)
def proj(a):
    p = np.frombuffer(a, dtype=np.int32).reshape(-1, 2) / 1e7
    return np.stack([(p[:, 0] - LON0) * MX, (p[:, 1] - LAT0) * MY], 1).astype(np.float32)
num = lambda s: float(''.join(c for c in s.split()[0].split(';')[0].replace(',', '.') if c in '0123456789.-') or 'nan') if s else float('nan')
def numero(s):
    try: return num(s)
    except (ValueError, IndexError): return float('nan')
cam = pickle.load(open(B + '/cam.pkl', 'rb')); rel, soltos = pickle.load(open(B + '/rel.pkl', 'rb')); diz('lido')
RUAS = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link', 'service', 'road', 'busway'}
def classe_area(t):
    n, l, z, w = t.get('natural'), t.get('landuse'), t.get('leisure'), t.get('waterway')
    if n == 'water' or w in ('riverbank', 'dock') or l in ('reservoir', 'basin'): return 'agua'
    if z == 'swimming_pool': return 'piscina'
    if n in ('wood', 'scrub') or l == 'forest': return 'mata'
    if z in ('pitch', 'track'): return 'quadra'
    if z in ('park', 'garden', 'golf_course', 'nature_reserve', 'common', 'dog_park', 'playground') or l in ('grass', 'meadow', 'village_green', 'recreation_ground', 'cemetery', 'flowerbed', 'greenfield') or n in ('grassland', 'heath') or t.get('place') == 'square' and t.get('surface') in ('grass', 'ground'): return 'verde'
    if t.get('highway') in ('pedestrian', 'footway') and t.get('area') == 'yes' or t.get('place') == 'square': return 'praca'
    if t.get('amenity') == 'parking' and t.get('parking', 'surface') == 'surface': return 'patio'
    if t.get('aeroway') in ('runway', 'taxiway', 'apron') : return 'pista'
def altura(t):
    h = numero(t.get('height')); m = numero(t.get('min_height'))
    if not h == h: a = numero(t.get('building:levels')); h = a * 3 + .5 if a == a else float('nan')
    if not m == m: a = numero(t.get('building:min_level')); m = a * 3 if a == a else 0.
    return h, max(0., m)
# estação e garagem embaixo da terra também estão no mapa como prédio
enterrado = lambda t: t.get('location') == 'underground' or t.get('layer', '0').startswith('-') or t.get('building') in ('demolished', 'razed')
ruas = []; trilhos = []; areas = []; pred = []; indice = {}; riachos = []; especiais = []
membros = {x[1] for r in rel if r[1].get('type') in ('multipolygon', 'building') for x in r[2] if x[0] == 'w'}
for i, t, ids, xy in cam:
    if i in membros: indice[i] = (ids, xy)
    fechado = len(ids) > 3 and ids[0] == ids[-1]
    if ('building' in t or 'building:part' in t) and fechado:
        if t.get('building') in ('no', 'roof') and 'building:part' not in t and 'height' not in t or enterrado(t): continue
        h, m = altura(t); pred.append((proj(xy)[:-1], h, m, t.get('building', t.get('building:part')), t.get('building:colour') or t.get('roof:colour')))
        continue
    k = t.get('highway')
    if k in RUAS and not (t.get('area') == 'yes'):
        if len(ids) > 1: ruas.append((i, t, np.frombuffer(ids, dtype=np.int64).copy(), proj(xy)))
        continue
    if k == 'cycleway' and len(ids) > 1 and t.get('tunnel') != 'yes': trilhos.append(('ciclo', t, proj(xy))); continue
    r = t.get('railway')
    if r in ('rail', 'subway', 'light_rail', 'monorail', 'tram') and len(ids) > 1: trilhos.append((r, t, proj(xy))); continue
    if t.get('waterway') in ('river', 'canal', 'stream') and len(ids) > 1 and t.get('tunnel') not in ('yes', 'culvert'): riachos.append((t['waterway'], proj(xy))); continue
    c = classe_area(t)
    if c and fechado: areas.append((c, proj(xy), [], t.get('name')))
    if t.get('man_made') in ('tower', 'mast', 'bridge') or 'bridge:support' in t: especiais.append((t, proj(xy)))
diz('ruas', len(ruas), 'prédios', len(pred), 'áreas', len(areas), 'trilhos', len(trilhos))
# áreas e prédios com furos ou em pedaços
def costurar(ws):
    pontas = [(list(np.frombuffer(a, dtype=np.int64)), proj(b)) for a, b in ws]; aneis = []
    while pontas:
        ids, p = pontas.pop(); mudou = True
        while ids[0] != ids[-1] and mudou:
            mudou = False
            for k, (i2, p2) in enumerate(pontas):
                if i2[0] == ids[-1]: ids += i2[1:]; p = np.vstack([p, p2[1:]]); mudou = True
                elif i2[-1] == ids[-1]: ids += i2[-2::-1]; p = np.vstack([p, p2[-2::-1]]); mudou = True
                if mudou: pontas.pop(k); break
        if ids[0] == ids[-1] and len(ids) > 3: aneis.append(p)
    return aneis
rm = 0
for i, t, m in rel:
    if t.get('type') not in ('multipolygon', 'building'): continue
    eh = 'building' in t or 'building:part' in t; c = None if eh else classe_area(t)
    if not eh and not c or eh and enterrado(t): continue
    fora, dentro = [], []
    for tipo, ref, papel in m:
        if tipo != 'w': continue
        w = indice.get(ref) or (soltos[ref][1:] if ref in soltos else None)
        if w is None: continue
        (dentro if papel == 'inner' else fora).append(w)
    fora = costurar(fora)
    if not fora: continue
    rm += 1
    if eh:
        h, mi = altura(t)
        for a in fora: pred.append((a[:-1], h, mi, t.get('building', 'yes'), t.get('building:colour')))
    else:
        d = costurar(dentro)
        for a in fora: areas.append((c, a, d, t.get('name')))
diz('relações usadas', rm, 'proibições', sum(1 for r in rel if str(r[1].get('type')).startswith('restriction')))
proib = [(t, m) for i, t, m in rel if str(t.get('type')).startswith('restriction')]
nos = [(i, t, (x / 1e7 - LON0) * MX, (y / 1e7 - LAT0) * MY) for i, t, x, y in pickle.load(open(B + '/nos.pkl', 'rb'))]
pickle.dump({'LAT0': LAT0, 'LON0': LON0, 'MX': MX, 'MY': MY}, open(B + '/proj.pkl', 'wb'))
for n, v in (('ruas', ruas), ('trilhos', (trilhos, riachos, especiais)), ('areas', areas), ('proib', proib), ('pontos', nos)): pickle.dump(v, open(f'{B}/a_{n}.pkl', 'wb'), 5)
# prédios em vetores únicos, para caber na memória e dividir entre processos
n = np.array([len(p[0]) for p in pred], dtype=np.int32); ini = np.concatenate([[0], np.cumsum(n)])
np.savez(B + '/a_predios.npz', pts=np.concatenate([p[0] for p in pred]), ini=ini, h=np.array([p[1] for p in pred], dtype=np.float32), m=np.array([p[2] for p in pred], dtype=np.float32), tipo=np.array([(p[3] or 'yes')[:12] for p in pred]))
diz('pronto', 'tipos', collections.Counter(p[3] for p in pred).most_common(12))
