# etapa E: a malha de ruas para calcular rotas no aparelho (depois da pintura, que diz onde ficou cada faixa)
import pickle, sys, os, time, collections, math, json
import numpy as np, shapely
from comum_mapa import *
B, SAI = sys.argv[1], sys.argv[2]; t0 = time.time(); diz = lambda *a: print(round(time.time() - t0, 1), *a, flush=True)
R = [r for r in pickle.load(open(B + '/b_ruas.pkl', 'rb')) if r['serv'] != 2 and not (r['priv'] and r['serv'])]
sinais = {i for i, t, x, y in pickle.load(open(B + '/a_pontos.pkl', 'rb')) if t.get('highway') == 'traffic_signals'}; diz('lido', len(R))
usos = collections.Counter(); [usos.update(r['ids'].tolist()) for r in R]
for r in R: usos[int(r['ids'][0])] += 5; usos[int(r['ids'][-1])] += 5
no_id = {}; nxy = []
def no(i, p):
    k = no_id.get(i)
    if k is None: k = no_id[i] = len(nxy); nxy.append(p)
    return k
E = []; por_rua = collections.defaultdict(list)     # trechos: (a, b, rua, pontos, alturas)
for k, r in enumerate(R):
    r['alt_ok'] = bool(r['ponte'] or r['tunel']); P, Z, I = adensar(r); ids = r['ids'].tolist(); ini = 0
    for j in range(1, len(ids)):
        if usos[ids[j]] < 2 and j < len(ids) - 1: continue
        a, b = no(ids[ini], r['xy'][ini]), no(ids[j], r['xy'][j]); q, z = P[I[ini]:I[j] + 1], Z[I[ini]:I[j] + 1]
        if a != b or len(q) > 2: por_rua[r['id']].append((len(E), ids[ini], ids[j])); E.append((a, b, k, q, z, any(i in sinais for i in ids[ini + 1:j])))
        ini = j
diz('nós', len(nxy), 'trechos', len(E)); nxy = np.array(nxy)
# parte ligada: de onde dá para ir e voltar do centro
fr = np.array([e[0] for e in E]); to = np.array([e[1] for e in E]); mao = np.array([R[e[2]]['mao'] for e in E]); N = len(nxy)
def alcanca(orig, dest, s):
    o = np.argsort(orig, kind='stable'); ini = np.searchsorted(orig[o], np.arange(N + 1)); d = dest[o]; v = np.zeros(N, bool); v[s] = True; f = np.array([s])
    while len(f):
        cont = ini[f + 1] - ini[f]; ix = np.repeat(ini[f] - np.r_[0, np.cumsum(cont)[:-1]], cont) + np.arange(cont.sum()); g = np.unique(d[ix]); f = g[~v[g]]; v[f] = True
    return v
ida = mao >= 0; volta = mao <= 0; O = np.r_[fr[ida], to[volta]]; D = np.r_[to[ida], fr[volta]]
centro = np.argmin(np.hypot(*(nxy - np.array([1696., 5465.])).T)); graus = np.bincount(np.r_[fr, to], minlength=N); perto = np.argsort(np.hypot(*(nxy - nxy[centro]).T))[:300]; s = perto[np.argmax(graus[perto])]
bom = alcanca(O, D, s) & alcanca(D, O, s); diz('ligados', round(bom.mean(), 4))
fica = bom[fr] & bom[to]; E = [e for e, f in zip(E, fica) if f]; novo_e = np.cumsum(fica) - 1
# ordena nós por vizinhança, para as diferenças ficarem pequenas
def morton(p):
    q = ((p - p.min(0)) / 40).astype(np.int64); r = np.zeros(len(q), np.int64)
    for b in range(13): r |= ((q[:, 0] >> b & 1) << (2 * b)) | ((q[:, 1] >> b & 1) << (2 * b + 1))
    return r
us = np.unique(np.r_[[e[0] for e in E], [e[1] for e in E]]); us = us[np.argsort(morton(nxy[us]), kind='stable')]; pos = np.full(N, -1); pos[us] = np.arange(len(us)); XY = np.rint(nxy[us] * U).astype(np.int64); sn = np.zeros(len(us), np.int64)
for i, k in no_id.items():
    if i in sinais and pos[k] >= 0: sn[pos[k]] = 1
ordem = sorted(range(len(E)), key=lambda i: (pos[E[i][0]], pos[E[i][1]])); nova = np.empty(len(E), np.int64); nova[ordem] = np.arange(len(E))
# onde o carro anda: o meio da primeira faixa, da faixa do meio e da última, em dm à direita do meio da rua, sem contar as de ônibus
PINT = {r['id']: r for r in pickle.load(open(B + '/c_pintura.pkl', 'rb'))['ruas']}
def onde_anda(r):
    p = PINT[r['id']]; n = max(1, p['nf'] + p['nb']); w = p['w']; q = []
    for da, dele, bus, meia in ((p['nb'], p['nf'], p['bus_f'], p['esq'] - p['ce']), (p['nf'], p['nb'], p['bus_b'], p['dir'] - p['cd']))[:1 if r['mao'] else 2]:
        livres = [i for i in range(dele) if i >= len(bus) or not bus[i]] or list(range(dele)); k = len(livres)
        q += [round(((da + livres[j] + .5) * w + .35 - meia) * 10) for j in (0, k // 2, k - 1)] if k and (n > 1 or r['mao']) else [round(meia * 5)] * 3
    return q
def padrao(r):
    n, c = r['faixas'], r['c']; l = n * 3.4 + 1.6 if r['lig'] else max(n * 3.25 + .8, [8, 8, 7.4, 7.4, 8.2, 7, 6.6 if r['mao'] else 7.4, 5.5, 3.6][c]); n = max(1, n); w = (l - .7) / n; f = lambda da, k: [round(((da + j + .5) * w + .35 - l / 2) * 10) for j in (0, k // 2, k - 1)] if k and (n > 1 or r['mao']) else [round(l * 2.5)] * 3
    return f(0, n) if r['mao'] else f(n // 2, n - n // 2) + f(n - n // 2, n // 2)
proprias = 0
nomes = {'': 0}; tx = ['']
def nome(s):
    s = s.replace('\n', ' ').strip()
    if s not in nomes: nomes[s] = len(tx); tx.append(s)
    return nomes[s]
V = [[1, len(us), len(E)], np.c_[np.diff(np.vstack([[0, 0], XY]), axis=0), sn].ravel()]; an = 0; af = 0; pts = 0; cont = collections.Counter()
for i in ordem:
    a, b, k, q, z, sinal = E[i]; r = R[k]; A, C = pos[a], pos[b]; alto = np.abs(z).max() > .05
    if not alto and len(q) > 2: q = shapely.get_coordinates(shapely.simplify(shapely.linestrings(q), .3))
    inn = np.rint(q[1:-1] * U).astype(np.int64); inn = inn if len(inn) else np.zeros((0, 2), np.int64)
    fl = r['c'] | r['lig'] << 4 | (r['mao'] != 0) << 5 | r['rot'] << 6 | r['priv'] << 7 | bool(r['ponte']) << 8 | bool(r['tunel']) << 9 | alto << 10 | sinal << 11 | bool(r['dest']) << 12 | bool(r['ref'] and r['ref'] != r['nome']) << 13 | (r['mao'] < 0) << 14 | (r['chao'] in ('unpaved', 'ground', 'dirt', 'gravel', 'earth', 'sand', 'compacted', 'fine_gravel')) << 15
    onde = onde_anda(r); propria = max(abs(a - b) for a, b in zip(onde, padrao(r))) > 2; proprias += propria; fl |= int(propria) << 16
    n = nome(r['nome']); v = [A - af, C - A, fl, r['faixas'] << 4 | (r['lim'] // 10), n - an, len(inn)]; an = n; af = A
    if r['dest']: v.append(nome(arrumar(r['dest'].replace(';', ', '))))
    if r['ref'] and r['ref'] != r['nome']: v.append(nome(r['ref'].replace(';', ' / ')))
    if propria: v += onde
    V.append(v); pts += len(inn)
    if len(inn): V.append(np.diff(np.vstack([XY[A], inn]), axis=0).ravel())
    if alto: V.append(np.rint(z * 10).astype(np.int64))
    cont[r['c']] += 1
diz('pontos', pts, cont, 'com faixas próprias', proprias)
# conversões proibidas: (nó, trecho de chegada, trecho de saída, só pode esta?)
F = []; perd = collections.Counter(); vistos = set()
for t, m in pickle.load(open(B + '/a_proib.pkl', 'rb')):
    tp = t.get('restriction') or ''
    if not tp or t.get('type') == 'restriction:hgv' or 'motorcar' in t.get('except', ''): perd['outra'] += 1; continue
    de = [x[1] for x in m if x[2] == 'from']; pa = [x[1] for x in m if x[2] == 'to']; via = [x[1] for x in m if x[2] == 'via' and x[0] == 'n']
    if not via or not de or not pa: perd['via rua'] += 1; continue
    v = via[0]; k = no_id.get(v)
    if k is None or pos[k] < 0: perd['fora'] += 1; continue
    ea = [int(nova[novo_e[e]]) for w in de for e, x, y in por_rua.get(w, []) if v in (x, y) and fica[e]]; eb = [int(nova[novo_e[e]]) for w in pa for e, x, y in por_rua.get(w, []) if v in (x, y) and fica[e]]; so = tp.startswith('only')
    for x in ea:
        for y in eb:
            if (k, x, y) in vistos or (x == y and so): continue
            vistos.add((k, x, y)); F.append((int(pos[k]), x, y, int(so)))
F.sort(); F = np.array(F); diz('proibições', len(F), dict(perd)); V.append([len(F)]); V.append(np.c_[np.diff(np.r_[0, F[:, 0]]), F[:, 1:3], F[:, 3]].ravel())
b = varint(np.concatenate([np.asarray(v, dtype=np.int64).ravel() for v in V])); txt = '\n'.join(tx).encode()
os.makedirs(SAI, exist_ok=True); open(SAI + '/grafo.bin', 'wb').write(np.array([len(b), len(txt)], '<u4').tobytes() + b + txt); diz('grafo.bin', round((len(b) + len(txt)) / 1e6, 1), 'MB; nomes', len(tx))
pickle.dump({'nomes': tx, 'xy': nxy[us], 'E': [(int(pos[E[i][0]]), int(pos[E[i][1]]), E[i][2], E[i][3]) for i in ordem], 'R': [{k: r[k] for k in ('id', 'c', 'lig', 'serv', 'priv', 'mao', 'nome', 'ref', 'lim', 'ponte', 'tunel', 'cam')} for r in R]}, open(B + '/e_grafo.pkl', 'wb'), 5); diz('fim')
