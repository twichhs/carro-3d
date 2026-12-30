# etapa B: classe e largura de cada rua, cruzamentos, e a altura das pontes e rampas (a cidade é plana; só viaduto sobe e só túnel desce)
import pickle, sys, time, heapq, collections, math
import numpy as np, shapely
from shapely import STRtree
B = sys.argv[1]; t0 = time.time(); diz = lambda *a: print(round(time.time() - t0, 1), *a, flush=True)
ruas = pickle.load(open(B + '/a_ruas.pkl', 'rb')); trilhos, riachos, esp = pickle.load(open(B + '/a_trilhos.pkl', 'rb')); diz('lido', len(ruas))
ORDEM = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'unclassified': 5, 'road': 5, 'residential': 6, 'living_street': 7, 'busway': 7, 'service': 8}
def simnao(v): return v not in (None, 'no', '0', 'false')
def inteiro(v):
    try: return int(float(v.split(';')[0].split('|')[0]))
    except (ValueError, AttributeError): return None
# o que as etiquetas dizem da pintura da pista, para a etapa das faixas
PINTADO = {a + b for a in ('lanes', 'turn:lanes', 'busway', 'lanes:bus', 'lanes:psv', 'bus:lanes', 'psv:lanes', 'cycleway') for b in ('', ':forward', ':backward', ':left', ':right', ':both')} | {'lane_markings', 'shoulder', 'surface', 'destination:street', 'destination:ref'}
R = []
for i, t, ids, xy in ruas:
    k = t['highway']; lig = k.endswith('_link'); c = ORDEM[k.removesuffix('_link')]
    acesso = t.get('motor_vehicle') or t.get('vehicle') or t.get('access'); priv = acesso in ('private', 'no') or k == 'busway'
    if k == 'service' and t.get('service') in ('parking_aisle', 'driveway', 'emergency_access', 'drive-through'): serv = 2
    elif k == 'service': serv = 1
    else: serv = 0
    ow = t.get('oneway'); mao = -1 if ow == '-1' else 1 if (simnao(ow) and ow not in ('reversible', 'alternating')) or t.get('junction') in ('roundabout', 'circular') or (k in ('motorway', 'motorway_link') and ow != 'no') else 0
    f = inteiro(t.get('lanes'))
    if not f or f > 9: f = {0: 3, 1: 3, 2: 3 if mao else 4, 3: 2 if mao else 2, 4: 2, 5: 2, 6: 2, 7: 1, 8: 1}[c] if not lig else 1
    if lig: larg = f * 3.4 + 1.6
    else: larg = max(f * 3.25 + .8, {0: 8, 1: 8, 2: 7.4, 3: 7.4, 4: 8.2, 5: 7, 6: 7.4 if not mao else 6.6, 7: 5.5, 8: 3.6}[c])
    try: larg = min(30, max(3, float(t['width'].split()[0].replace(',', '.')))) if 'width' in t else larg
    except ValueError: pass
    ponte = simnao(t.get('bridge')); tunel = simnao(t.get('tunnel')) and t.get('tunnel') != 'building_passage'
    cam = inteiro(t.get('layer')); cam = cam if cam is not None else (1 if ponte else -1 if tunel else 0)
    lim = inteiro(t.get('maxspeed'))
    R.append({'id': i, 'c': c, 'lig': lig, 'serv': serv, 'priv': priv, 'mao': mao, 'faixas': f, 'larg': larg, 'ponte': ponte, 'tunel': tunel, 'cam': cam, 'lim': lim if lim and 10 <= lim <= 120 else 0, 'nome': t.get('name') or '', 'ref': t.get('ref') or '', 'rot': t.get('junction') in ('roundabout', 'circular'), 'ids': ids, 'xy': xy.astype(np.float64), 'chao': t.get('surface'), 'dest': t.get('destination') or '', 'fx': t.get('turn:lanes') or '', 'et': {k: v for k, v in t.items() if k in PINTADO}})
usos = collections.Counter(int(n) for r in R for n in r['ids']); pontas = collections.Counter()
for r in R:
    for n in (r['ids'][0], r['ids'][-1]): pontas[int(n)] += 1
diz('classes', collections.Counter(r['c'] for r in R))
# o que cada ponte atravessa?
geo = [shapely.LineString(r['xy']) for r in R]; tg = [shapely.LineString(p) for _, _, p in trilhos]; rg = [shapely.LineString(p) for _, p in riachos]
ruas_t = STRtree(geo); tri_t = STRtree(tg); rio_t = STRtree(rg)
pin = set(); np_ = 0
# em que andar passa cada trilho; ciclovia e metrô embaixo da terra não contam
andar_trem = [None if k == 'ciclo' or t.get('tunnel') == 'yes' else inteiro(t.get('layer')) or (1 if simnao(t.get('bridge')) else 0) for k, t, _ in trilhos]
for k, r in enumerate(R):
    if not r['ponte'] and not r['tunel']: continue
    sinal = -1 if r['tunel'] else 1; g = geo[k]; cruza = 0
    for j in ruas_t.query(g, predicate='intersects'):
        o = R[j]
        if j == k or o['cam'] == r['cam'] or o['serv'] == 2 or (sinal > 0) != (o['cam'] < r['cam']): continue
        x = g.intersection(geo[j])
        if x.is_empty: continue
        p = x.representative_point()
        # nas pontas é encontro, não cruzamento
        if min(p.distance(shapely.Point(r['xy'][0])), p.distance(shapely.Point(r['xy'][-1]))) < 3 and (set(map(int, o['ids'])) & {int(r['ids'][0]), int(r['ids'][-1])}): continue
        cruza = max(cruza, 1)
        if not o['ponte'] and not o['tunel']:
            d = np.hypot(*(o['xy'] - np.array([p.x, p.y])).T); pin.add(int(o['ids'][d.argmin()]))
    # trem que passa por cima da ponte não conta
    trem = any(andar_trem[j] is not None and andar_trem[j] < r['cam'] + (0 if simnao(trilhos[j][1].get('bridge')) else 1) for j in tri_t.query(g, predicate='intersects'))
    if sinal > 0:
        alt = 6. * max(1, min(3, r['cam'])) if cruza or trem else (3. if g.length > 60 else (1.2 if g.length > 25 else 0))
        if trem and not cruza: alt = max(alt, 7.)
    else: alt = -6. if cruza or g.length > 40 else 0
    r['alt'] = alt
    if alt: np_ += 1
diz('pontes e túneis com altura', np_, 'nós presos ao chão', len(pin))
# a malha de pontos: quem é vizinho de quem, a que distância e com que rampa
viz = collections.defaultdict(list)
def ligar():
    viz.clear()
    for r in R:
        d = np.hypot(*np.diff(r['xy'], axis=0).T); inc = {0: .05, 1: .055, 2: .06, 3: .07}.get(r['c'], .09)
        for a, b, l in zip(r['ids'][:-1].tolist(), r['ids'][1:].tolist(), d.tolist()): viz[a].append((b, l, inc)); viz[b].append((a, l, inc))
# a altura da ponte se espalha pelas ruas vizinhas, em rampa
def espalhar(sinal):
    h = {}; fila = []
    for r in R:
        if r.get('alt', 0) * sinal <= 0: continue
        for n in r['ids'].tolist():
            a = abs(r['alt'])
            if h.get(n, 0) < a: h[n] = a; heapq.heappush(fila, (-a, n))
    while fila:
        a, n = heapq.heappop(fila); a = -a
        if h[n] > a: continue
        for m, l, inc in viz[n]:
            v = a - l * inc
            if v > .02 and h.get(m, 0) < v: h[m] = v; heapq.heappush(fila, (-v, m))
    return h
# até onde a pista pode subir, a partir de pontos com altura certa: 11 m a cada 100
def limitar(h, rampa=.11):
    fila = [(v, n) for n, v in h.items()]; heapq.heapify(fila)
    while fila:
        a, n = heapq.heappop(fila)
        if h[n] < a: continue
        for m, l, _ in viz[n]:
            v = a + l * rampa
            if v < 19 and h.get(m, 99) > v: h[m] = v; heapq.heappush(fila, (v, m))
    return h
bocas = {int(n): float(r['alt']) for r in R if r.get('alt', 0) < 0 for n in (r['ids'][0], r['ids'][-1])}
def alturas():
    cima = espalhar(1); baixo = espalhar(-1)
    # quem passa por baixo de um viaduto fica no chão, e quem chega nele também não pode estar alto
    teto = limitar({n: 0. for n in pin})
    # e quem vem de um viaduto e entra num túnel desce antes da boca, a céu aberto
    boca = limitar(dict(bocas))
    dentro = {int(n) for r in R if r.get('alt', 0) < 0 for n in r['ids'][1:-1]}; alt = {}
    for n in cima.keys() | baixo.keys():
        t = teto.get(n, 99); c = 0 if n in dentro else min(cima.get(n, 0), t); z = c - min(baixo.get(n, 0), t)
        alt[n] = min(z, boca.get(n, 99)) if c > 0 else z
    return alt
ligar(); alt = alturas(); diz('primeira passada', len(alt))
# ---------- onde duas pistas se separam no alto, elas andam coladas até uma sair de cima da outra ----------
S = [np.r_[0, np.cumsum(np.hypot(*np.diff(r['xy'], axis=0).T))] for r in R]
mexe = {int(n) for r in R if any(abs(alt.get(int(n), 0)) > .05 for n in r['ids']) for n in r['ids']}
saem = collections.defaultdict(list)
for k, r in enumerate(R):
    if r['serv'] == 2 or r.get('alt', 0) < 0: continue
    ids = r['ids'].tolist()
    for i, n in enumerate(ids):
        if n not in mexe: continue
        if i < len(ids) - 1: saem[n].append((k, i, 1))
        if i: saem[n].append((k, i, -1))
def sentido(k, i, d):
    v = R[k]['xy'][i + d] - R[k]['xy'][i]; return v / (np.hypot(*v) or 1)
def andar(k, i, d, ate=170.):
    """segue a pista, emendando na continuação mais reta: um ponto a cada 2 m, com a rua, a posição nela e a altura"""
    q, falta = [], ate
    while falta > 0:
        r, s = R[k], S[k]; l = s[-1] - s[i] if d > 0 else s[i]; a = s[i] + d * np.arange(2. if q else 0., min(l, falta) + .01, 2.)
        q.append(np.c_[np.interp(a, s, r['xy'][:, 0]), np.interp(a, s, r['xy'][:, 1]), np.full(len(a), k), a, np.interp(a, s, [alt.get(n, 0.) for n in r['ids'].tolist()]), np.full(len(a), r['larg'] / 2)])
        falta -= l; f = len(s) - 1 if d > 0 else 0; u = -sentido(k, f, -d); melhor = (.8,)
        for k2, i2, d2 in saem.get(int(r['ids'][f]), ()):
            c = float(u @ sentido(k2, i2, d2))
            if k2 != k and c > melhor[0]: melhor = (c, k2, i2, d2)
        if len(melhor) < 2: break
        _, k, i, d = melhor
    return np.vstack(q)
postos = collections.defaultdict(dict); conta = [0]; cola = {}
def posto(k, s):
    """o ponto da rua nessa posição; se não há nenhum perto, cria"""
    i = int(np.abs(S[k] - s).argmin())
    if abs(S[k][i] - s) < 1: return int(R[k]['ids'][i])
    for q, n in postos[k].items():
        if abs(q - s) < 1: return n
    conta[0] -= 1; postos[k][s] = conta[0]; return conta[0]
juntas = 0
for n, v in saem.items():
    if len(v) < 3: continue
    v = sorted(v, key=lambda x: (R[x[0]]['lig'], R[x[0]]['c'], -R[x[0]]['larg'], x[0])); feitos = {}
    for a in range(len(v)):
        for b in range(a + 1, len(v)):
            if v[a][0] == v[b][0] or sentido(*v[a]) @ sentido(*v[b]) < .5: continue
            for x in (a, b):
                if x not in feitos: feitos[x] = andar(*v[x])
            A, F = feitos[a], feitos[b]     # a principal e a que sai dela
            d = np.hypot(F[:, None, 0] - A[None, :, 0], F[:, None, 1] - A[None, :, 1]); j = d.argmin(1); solta = d.min(1) > F[:, 5] + A[j, 5] + .5
            fim = int(solta.argmax()) if solta.any() else len(F)
            if fim < 4 or not ((np.abs(F[:fim, 4] - A[j[:fim], 4]) > .3) & (np.maximum(F[:fim, 4], A[j[:fim], 4]) > .3)).any(): continue
            juntas += 1
            for q in sorted({*range(4, fim, 4), fim - 1}):
                f, g = posto(int(F[q, 2]), F[q, 3]), posto(int(A[j[q], 2]), A[j[q], 3])
                if f != g: cola.setdefault(f, g)
for k, novos in postos.items():
    r = R[k]; s = np.array(sorted(novos)); o = np.argsort(np.r_[S[k], s], kind='stable')
    r['xy'] = np.r_[r['xy'], np.c_[np.interp(s, S[k], r['xy'][:, 0]), np.interp(s, S[k], r['xy'][:, 1])]][o]; r['ids'] = np.r_[r['ids'], [novos[x] for x in s]].astype(np.int64)[o]
diz('separações', juntas, 'pontos novos', -conta[0]); ligar(); base = alt = alturas()
# a pista que sai copia a altura da principal enquanto está sobre ela; depois segue a sua, com rampa de no máximo 14 m a cada 100
for _ in range(4):
    preso = {**{f: alt.get(g, 0.) for f, g in cola.items()}, **bocas}
    sobe = limitar({**{n: 0. for n in pin}, **preso}, .14); desce = {n: -v for n, v in limitar({n: -v for n, v in preso.items()}, .14).items()}; alt = {}
    for n in base.keys() | sobe.keys() | desce.keys():
        z, p, t = base.get(n, 0.), desce.get(n, -99.), sobe.get(n, 99.); z = (p + t) / 2 if p > t else min(max(z, p), t)
        if abs(z) > .02: alt[n] = z
diz('nós com altura', len(alt))
for r in R:
    r['z'] = np.array([alt.get(int(n), 0.) for n in r['ids']], dtype=np.float32)
    r['no'] = np.array([usos[int(n)] > 1 for n in r['ids']])
pickle.dump(R, open(B + '/b_ruas.pkl', 'wb'), 5); diz('pronto', sum(1 for r in R if np.abs(r['z']).max() > .05), 'ruas com desnível')
