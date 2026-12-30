# etapa C2: corta a cidade em blocos de 500 m e grava cada um num arquivo pequeno (quem lê é src/mundo/bloco.ts)
#
# Tudo são inteiros em varint (comum_mapa.varint); onde diz "pontos", cada um é a diferença para o ponto anterior.
#   3                                                 versão do formato
#   prédios:  quantos; de cada um: altura x4, base x4, n, n pontos (1/8 m)
#   asfalto:  duas vezes, ruas e depois avenidas: quantas áreas; de cada uma: quantos anéis; de cada anel: n, n pontos (1/8 m)
#   zebrados: quantos; de cada um: rumo (0 a 1023), n, n pontos (1/16 m)
#   linhas:   quantas; de cada uma: tipo x2 (+1 se tem altura), onde o tracejado começa (dm), n, n pontos (1/16 m, e altura x10)
#   viadutos: quantos; de cada um: classe da rua, largura x10, n, n pontos (1/8 m, e altura x10)
#   marcas:   quantas; de cada uma: tipo, x e y (1/16 m), altura x10, rumo (0 a 1023), esquerda, direita e comprimento x10, extra
#   placas:   quantas; de cada uma: tipo, x e y (1/8 m), altura x10, rumo (0 a 1023), texto
#   lugares:  quantos; de cada um: categoria, importância, x e y (1/8 m), altura do prédio, texto
#   textos:   quantos bytes; os textos em UTF-8, um por linha (0 é nenhum, 1 é o primeiro)
import re, pickle, sys, time, os, collections, multiprocessing as mp
import numpy as np, shapely
from shapely import STRtree
from comum_mapa import *
B, SAI = sys.argv[1], sys.argv[2]; SO = [float(v) for v in sys.argv[3].split(',')] if len(sys.argv) > 3 else None  # recorte em km: x0,y0,x1,y1
t0 = time.time(); diz = lambda *a: print(round(time.time() - t0, 1), *a, flush=True)
if SO: q = np.array(SO) * 1000; dentro = lambda p, m=600: (p[:, 0].max() > q[0] - m) & (p[:, 0].min() < q[2] + m) & (p[:, 1].max() > q[1] - m) & (p[:, 1].min() < q[3] + m)
else: dentro = lambda p, m=0: True
D = pickle.load(open(B + '/c_pintura.pkl', 'rb')); R = [r for r in D['ruas'] if dentro(r['P'])]
AVENIDA = 3                                        # até esta classe a rua é pintada como avenida
def centrar(r):
    """o meio do asfalto, quando ele é mais largo de um lado (ciclofaixa, acostamento)"""
    P, d = r['P'], (r['esq'] - r['dir']) / 2
    if abs(d) < .05 or len(P) < 2: return P
    u = np.diff(P, axis=0); l = np.hypot(*u.T); u = u / np.maximum(l, 1e-6)[:, None]; m = np.vstack([u[:1], u]) + np.vstack([u, u[-1:]]); k = np.maximum(.5, (m * m).sum(1) / 2)
    return P + np.c_[-m[:, 1] / k, m[:, 0] / k] * d
chao, alto = [], []                                # (linha, metade da largura, avenida?, a rua) e (linha, alturas, a rua)
for r in R:
    if r['priv'] and r['serv'] or len(r['P']) < 2: continue
    P, Z = centrar(r), r['Z']; baixo = np.abs(Z) < .05; seg = baixo[:-1] & baixo[1:]; i = 0
    while i < len(seg):
        j = i
        while j + 1 < len(seg) and seg[j + 1] == seg[i]: j += 1
        L = P[i:j + 2]
        if seg[i]: chao.append((shapely.LineString(L), (r['esq'] + r['dir']) / 2, r['c'] <= AVENIDA and not r['serv']))
        else: alto.append((shapely.LineString(L), Z[i:j + 2], r))
        i = j + 1
diz('chão', len(chao), 'alto', len(alto))
no_chao = np.array([shapely.LineString(r['P']) for r in R if not r['serv'] and not r['priv'] and not r['tunel'] and not r['ponte'] and r['cam'] == 0 and r['c'] <= 6 and len(r['P']) > 1], dtype=object)
CICLOVIA, TRILHO = 10, 11; TRACEJADAS = {0, 1, 3, 5, TRILHO}
linhas = [(t, shapely.LineString(p[:, :2]), p[:, 2], s) for t, p, s in D['linhas'] if dentro(p)]
marcas = np.array([m for m in D['marcas'] if not SO or q[0] <= m[1] < q[2] and q[1] <= m[2] < q[3]], dtype=float).reshape(-1, 9)
extra = [(g, c <= AVENIDA) for g, c in D['extra'] if dentro(shapely.get_coordinates(g))]; zebras = [(g, a) for g, a in D['zebras'] if dentro(shapely.get_coordinates(g))]
placas = [p for p in D['placas'] if not SO or q[0] <= p[1] < q[2] and q[1] <= p[2] < q[3]]; del D, R
trilhos, riachos, esp = pickle.load(open(B + '/a_trilhos.pkl', 'rb'))
def andar(t):
    try: return int(t.get('layer', '0'))
    except ValueError: return 0
trilhos = [x for x in trilhos if x[1].get('tunnel') not in ('yes', 'covered') and len(x[2]) > 1 and andar(x[1]) >= 0 and dentro(x[2])]
# trilho elevado: cada trecho emendado fica numa altura só, a menor que deixa as ruas passarem por baixo
par = {n: n for n, (k, t, p) in enumerate(trilhos) if k not in ('ciclo', 'monorail') and t.get('bridge') not in (None, 'no') and andar(t) > 0}
def raiz(n):
    while par[n] != n: n = par[n]
    return n
pontas = {}
for n in par:
    for f in (0, -1):
        c = tuple(np.rint(trilhos[n][2][f]).astype(int).tolist()); par[raiz(n)] = raiz(pontas.setdefault(c, n))
precisa = collections.defaultdict(float); A_alt = STRtree([g for g, *_ in alto])
for n in par:
    g = shapely.LineString(trilhos[n][2].astype(float))
    for j in A_alt.query(g, predicate='crosses'):
        l, z, r = alto[j]
        if r['cam'] >= andar(trilhos[n][1]): continue
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(shapely.get_coordinates(l), axis=0).T))]; h = float(np.interp(l.project(l.intersection(g).representative_point()), s, z)); precisa[raiz(n)] = max(precisa[raiz(n)], h + 1.9 + 3.4)
for n, (k, t, p) in enumerate(trilhos):
    z = 13. if k == 'monorail' else 0. if n not in par else 7. if precisa[raiz(n)] <= 7 else 13. if precisa[raiz(n)] <= 13 else 19.
    if k == 'ciclo' and t.get('bridge') not in (None, 'no'): continue      # passarela: a altura dela não está no mapa
    linhas.append((CICLOVIA if k == 'ciclo' else TRILHO, shapely.LineString(p.astype(float)), np.full(len(p), z), 0.))
diz('linhas', len(linhas), 'marcas', len(marcas), 'placas', len(placas))
D = np.load(B + '/a_predios.npz'); pts, ini, h, m, tipo = D['pts'].astype(float), D['ini'], D['h'], D['m'], D['tipo']
cx = np.add.reduceat(pts[:, 0], ini[:-1]) / np.diff(ini); cy = np.add.reduceat(pts[:, 1], ini[:-1]) / np.diff(ini)
ok = (cx > q[0]) & (cx < q[2]) & (cy > q[1]) & (cy < q[3]) if SO else np.ones(len(cx), bool)
h = np.where(np.isnan(h), np.where(np.isin(tipo, ['apartments', 'commercial', 'office']), 18., 5.5), h); ok &= (h - m) >= 1.6; h = np.where(h > 230, m + 9, h); idx = np.flatnonzero(ok)     # altura digitada errada no mapa
tam = np.diff(ini)[idx]; quem = np.repeat(np.arange(len(idx)), tam); sel = np.concatenate([np.arange(ini[i], ini[i + 1]) for i in idx]) if len(idx) else np.zeros(0, int)
# fecha os anéis e simplifica todos de uma vez
fim = np.cumsum(tam); fx = np.insert(sel, fim, ini[idx]); aneis = shapely.linearrings(pts[fx], indices=np.insert(quem, fim, np.arange(len(idx)))); pol = shapely.polygons(aneis)
area = shapely.area(pol); pol = shapely.simplify(pol, np.where(area > 400, .6, .4)); bom = (area > 9) & ~shapely.is_empty(pol); pol, idx, area = pol[bom], idx[bom], area[bom]; h, m, cx, cy = h[idx], m[idx], cx[idx], cy[idx]
# prédio com uma rua passando dentro dele, no chão, é erro do mapa ou está embaixo da terra
a, b = STRtree(pol).query(no_chao, predicate='intersects'); soma = np.zeros(len(pol)); np.add.at(soma, b, shapely.length(shapely.intersection(no_chao[a], pol[b]))); bom = (soma < 6) | (m > 4.4); diz('em cima da rua', int((~bom).sum())); pol, area, h, m, cx, cy = (v[bom] for v in (pol, area, h, m, cx, cy))
diz('prédios', len(pol), 'cantos', int(shapely.get_num_coordinates(pol).sum()))
bx, by = np.floor(cx / T).astype(int), np.floor(cy / T).astype(int); por = collections.defaultdict(list)
for i, k in enumerate(zip(bx.tolist(), by.tolist())): por[k].append(i)
# ---------- lugares com nome ----------
# importância: 0 aparece sempre (shopping, estação, hospital, parque, estádio), 1 é ponto de referência, 2 é o comércio do bairro
CAT, P = pickle.load(open(B + '/f_lugares.pkl', 'rb')); FORTE = {'shopping', 'hospital', 'estacao', 'aeroporto', 'estadio'}; MEDIO = {'posto', 'mercado', 'museu', 'parque', 'hotel', 'igreja', 'ensino', 'servico'}; lugares = collections.defaultdict(list)
# nome que só faz sentido lá dentro: portaria, bloco 3, torre B, salão de festas
DE_DENTRO = re.compile(r"carga e descarga|^(entrada|sa[ií]da|acesso|portaria|portão|guarita|recep[cç][aã]o|bloco|torre|pr[eé]dio|edif[ií]cio|ala|setor|anexo|galp[aã]o|sala|loja|casa|lote|quadra|m[oó]dulo|pavilh[aã]o|subsolo|andar|unidade)s?( [a-z0-9]{1,2}| \d+)?$|^(banheiros?|sanit[aá]rios?|vesti[aá]rios?|lixeiras?|casa de (m[aá]quinas|bombas)|caixa d.?[aá]gua|sal[aã]o de festas|churrasqueira|piscina|playground|estacionamento|garagem|biciclet[aá]rio|refeit[oó]rio|administra[cç][aã]o|dep[oó]sito|almoxarifado|cozinha|biblioteca|gin[aá]sio|audit[oó]rio|p[aá]tio|sem nome|cabine|zeladoria)$|^\d+$", re.I)
A_pr = STRtree(pol); pp = np.array([(p[2], p[3]) for p in P]); alt_l = np.zeros(len(P)); a, b = A_pr.query(shapely.points(pp), predicate='within'); np.maximum.at(alt_l, a, h[b])
for (c, nome, x, y, peso), z in zip(P, alt_l):
    k = CAT[c]
    if k in ('bairro',) or len(nome) < 2 or len(nome) > 44 or DE_DENTRO.search(nome): continue
    fama, tamanho = divmod(peso, 400)
    n = 0 if k in FORTE and (fama or tamanho > (25 if k in ('shopping', 'hospital') else 0) or k == 'estacao') or fama and k in MEDIO and tamanho > 60 else 1 if k in FORTE or fama or k in ('posto', 'mercado') or k in MEDIO and tamanho > 70 else 2
    lugares[(int(x // T), int(y // T))].append((c, n, x, y, min(230, z), nome))
diz('lugares', sum(map(len, lugares.values())), collections.Counter(l[1] for v in lugares.values() for l in v))
A_chao = STRtree([g for g, *_ in chao]); LC = np.array([w for _, w, _ in chao]); GC = np.array([g for g, *_ in chao], dtype=object); AV = np.array([a for *_, a in chao], dtype=bool)
A_li = STRtree([g for _, g, *_ in linhas]); A_al = STRtree([g for g, *_ in alto]); A_ex = STRtree([g for g, _ in extra]); A_ze = STRtree([g for g, _ in zebras])
def por_bloco(p):
    d = collections.defaultdict(list)
    for i, k in enumerate(zip(np.floor(p[:, 0] / T).astype(int).tolist(), np.floor(p[:, 1] / T).astype(int).tolist())): d[k].append(i)
    return d
b_marcas = por_bloco(marcas[:, 1:3]); b_placas = por_bloco(np.array([p[1:3] for p in placas], dtype=float).reshape(-1, 2))
diz('índices prontos')
polis = lambda g: [p for p in (g.geoms if hasattr(g, 'geoms') else [g]) if p.geom_type == 'Polygon' and p.area > .5]
trechos = lambda g: [p for p in (g.geoms if hasattr(g, 'geoms') else [g]) if p.geom_type == 'LineString' and p.length > .4]
UL = 16.                                           # a pintura é fina: guarda com 6 cm de precisão
giro = lambda a: int(round(a / (2 * np.pi) * 1024)) % 1024
def anel(v, c, o, ant, u=U):
    p = np.rint((c - o) * u).astype(np.int64); p = p[np.r_[True, np.any(np.diff(p, axis=0), axis=1)]]
    v.append([len(p)]); v.append(np.diff(np.vstack([ant, p]), axis=0).ravel()); return p[-1]
def recortar(g, z, caixa, separa=False):
    """os pedaços da linha dentro do bloco, com a altura de cada ponto e quanto já se andou até ali.
    separa: o que está no chão sai sem altura, e o que está no túnel não sai (lá quem pinta é a rota)"""
    plana = np.abs(z).max() < .04 if len(z) else True
    if plana: g = g.simplify(.05)
    if caixa.contains(g): pedacos = [g]
    else: pedacos = trechos(g.intersection(caixa))
    if not plana: cs = shapely.get_coordinates(g); s_ = np.r_[0, np.cumsum(np.hypot(*np.diff(cs, axis=0).T))]
    for p in pedacos:
        c = shapely.get_coordinates(p); ini_ = 0. if p is g else g.project(shapely.Point(c[0]))
        if plana: yield c, None, ini_; continue
        zz = np.interp([g.project(shapely.Point(x)) for x in c], s_, z)
        if not separa: yield c, zz, ini_; continue
        a, b = zz[:-1], zz[1:]; seg = np.where((np.abs(a) < .04) & (np.abs(b) < .04), 0, np.where((a < .04) & (b < .04), 2, 1)); anda = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
        lim = np.r_[0, np.flatnonzero(np.diff(seg)) + 1, len(seg)]
        for x, y in zip(lim[:-1], lim[1:]):
            if seg[x] == 0: yield shapely.get_coordinates(shapely.LineString(c[x:y + 1]).simplify(.05)), None, ini_ + anda[x]
            elif seg[x] == 1: yield c[x:y + 1], zz[x:y + 1], ini_ + anda[x]
def esquinas(ls):
    """as pontas de rua que são um encontro de verdade; onde a mesma rua só muda de trecho, o canteiro do meio segue inteiro"""
    pontas = collections.defaultdict(list)
    for g in ls:
        c = shapely.get_coordinates(g)
        for p, q in ((c[0], c[min(len(c) - 1, 2)]), (c[-1], c[-min(len(c), 3)])): d = q - p; pontas[tuple(np.rint(p * 5).astype(int).tolist())].append((p, d / (np.hypot(*d) or 1.)))
    fica = []; duvida = []
    for l in pontas.values(): (duvida if len(l) == 2 and l[0][1] @ l[1][1] < -.9 else fica).append(l[0][0])
    if duvida:                                     # uma terceira rua pode passar por ali sem ter ponta
        a, _ = A_chao.query(shapely.points(duvida), predicate='dwithin', distance=.4); fica += [p for p, n in zip(duvida, np.bincount(a, minlength=len(duvida))) if n > 2]
    return np.array(fica).reshape(-1, 2)
def fazer(k):
    i, j = k; o = np.array([i * T, j * T]); caixa = shapely.box(o[0], o[1], o[0] + T, o[1] + T); mg = caixa.buffer(30, join_style='mitre'); v = [[3]]; z2 = np.zeros((1, 2), np.int64); textos = {}
    texto = lambda s: textos.setdefault(' '.join(s.split()), len(textos) + 1) if s else 0
    # prédios: altos primeiro, vizinhos perto um do outro
    l = sorted(por.get(k, []), key=lambda n: (h[n] < 15, int((cy[n] - o[1]) // 50), cx[n])); v.append([len(l)]); ant = z2
    for n in l:
        c = shapely.get_coordinates(shapely.get_exterior_ring(pol[n]))[:-1]; p = np.rint((c - o) * U).astype(np.int64); p = p[np.r_[True, np.any(np.diff(p, axis=0), axis=1)]]; a2 = np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]); p = p if a2 > 0 else p[::-1]
        v.append([round(h[n] * 4), round(m[n] * 4), len(p)]); v.append(np.diff(np.vstack([ant, p]), axis=0).ravel()); ant = p[:1]
    # asfalto: une as ruas, arredonda as esquinas e separa as avenidas
    s = A_chao.query(mg, predicate='intersects'); e = A_ex.query(mg, predicate='intersects'); n2 = 0
    if len(s):
        b = shapely.buffer(GC[s], LC[s], quad_segs=3); ex = [extra[n] for n in e]
        ruas = shapely.union_all([*b[~AV[s]], *[g for g, a in ex if not a]]); aven = shapely.union_all([*b[AV[s]], *[g for g, a in ex if a]]); tudo = ruas.union(aven)
        perto = shapely.union_all(shapely.buffer(shapely.points(esquinas(GC[s])), 13, quad_segs=3))
        cantos = tudo.buffer(4.2, quad_segs=3).buffer(-4.2, quad_segs=3).intersection(perto).difference(tudo); da_rua = [p for p in polis(cantos) if p.area > .5 and p.distance(ruas) < .05] if not ruas.is_empty else []; da_av = [p for p in polis(cantos) if p not in da_rua]
        # a folga cola cada canto na pista, sem deixar um fio entre os dois
        grupos = [shapely.union_all([ruas, *[p.buffer(.04) for p in da_rua]]), shapely.union_all([aven, *[p.buffer(.04) for p in da_av]])]
    else: grupos = [shapely.Polygon()] * 2
    for g in grupos:
        v2 = []; n = 0; ant = z2
        for p in polis(g.simplify(.12).intersection(caixa)) if not g.is_empty else []:
            an = [p.exterior, *[f for f in p.interiors if shapely.Polygon(f).area > 6]]; n += 1; v2.append([len(an)])
            for a in an: ant = anel(v2, shapely.get_coordinates(a)[:-1], o, ant)
        v.append([n]); v += v2; n2 += n
    # zebrados: inteiros, no bloco em que está o meio deles
    v3 = []; n = 0; ant = z2
    for q_ in A_ze.query(caixa, predicate='intersects'):
        g, a = zebras[q_]; c = g.centroid
        if not (0 <= c.x - o[0] < T and 0 <= c.y - o[1] < T): continue
        n += 1; v3.append([giro(a)]); ant = anel(v3, shapely.get_coordinates(g.exterior)[:-1], o, ant, UL)
    v.append([n]); v += v3
    # linhas pintadas, trilhos e ciclovias
    v4 = []; n = 0; ant = z2
    for q_ in sorted(A_li.query(caixa, predicate='intersects').tolist(), key=lambda n: linhas[n][0]):
        t, g, z, s0 = linhas[q_]
        for c, zz, s in recortar(g, z, caixa, True):
            p = np.rint((c - o) * UL).astype(np.int64); muda = np.r_[True, np.any(np.diff(p, axis=0), axis=1)]; p = p[muda]
            if len(p) < 2: continue
            n += 1; v4.append([t * 2 + (zz is not None), round((s0 + s) * 10) % 360 if t in TRACEJADAS else 0, len(p)]); d = np.diff(np.vstack([ant, p]), axis=0); v4.append(d.ravel() if zz is None else np.c_[d, np.rint(zz[muda] * 10).astype(np.int64)].ravel()); ant = p[-1:]
    v.append([n]); v += v4; nl = n
    # pistas elevadas, rampas e túneis
    v5 = []; n = 0; ant = z2
    for q_ in A_al.query(caixa, predicate='intersects'):
        g, z, r = alto[q_]
        if r['tunel']: continue                    # o túnel é desenhado pela rota
        for c, zz, _ in recortar(g, z, caixa): p = np.rint((c - o) * U).astype(np.int64); zz = np.zeros(len(c)) if zz is None else zz; n += 1; v5.append([r['c'], round((r['esq'] + r['dir']) * 10), len(p)]); v5.append(np.c_[np.diff(np.vstack([ant, p]), axis=0), np.rint(zz * 10).astype(np.int64)].ravel()); ant = p[-1:]
    v.append([n]); v += v5
    # marcas no chão, placas e lugares
    l = sorted(b_marcas.get(k, []), key=lambda n: (marcas[n, 0], marcas[n, 1] // 60, marcas[n, 2])); v.append([len(l)])
    if l: a = marcas[l]; p = np.rint((a[:, 1:3] - o) * UL); v.append(np.c_[a[:, 0], np.diff(np.vstack([z2, p]), axis=0), np.rint(a[:, 3] * 10), np.rint(a[:, 4] / (2 * np.pi) * 1024) % 1024, np.rint(a[:, 5:8] * 10), a[:, 8]].astype(np.int64).ravel())
    l = sorted(b_placas.get(k, []), key=lambda n: (placas[n][0], placas[n][1] // 60, placas[n][2])); v.append([len(l)]); ant = np.zeros(2, np.int64)
    for n in l: t, x, y, z, a, tx = placas[n]; p = np.rint((np.array([x, y]) - o) * U).astype(np.int64); v.append([t, *(p - ant), round(z * 10), giro(a), int(tx) if t == 2 else texto(tx)]); ant = p
    l = sorted(lugares.get(k, []), key=lambda a: (a[1], a[2] // 60, a[3])); v.append([len(l)]); ant = np.zeros(2, np.int64)
    for c, n, x, y, z, nome in l: p = np.rint((np.array([x, y]) - o) * U).astype(np.int64); v.append([c, n, *(p - ant), round(z), texto(nome)]); ant = p
    if not n2 and not nl and not por.get(k): return 0
    tx = '\n'.join(textos).encode(); v.append([len(tx)]); d = varint(np.concatenate([np.asarray(x, dtype=np.int64).ravel() for x in v])) + tx; open(f'{SAI}/{i}_{j}.bin', 'wb').write(d); return len(d)
if __name__ == '__main__':
    os.makedirs(SAI, exist_ok=True); ch = set(por)
    for l in ([g for g, *_ in chao], [g for _, g, *_ in linhas], [g for g, *_ in alto]):
        for g in l:
            x0, y0, x1, y1 = g.bounds; ch.update((i, j) for i in range(int(x0 // T), int(x1 // T) + 1) for j in range(int(y0 // T), int(y1 // T) + 1))
    if SO: ch = {(i, j) for i, j in ch if q[0] <= i * T < q[2] and q[1] <= j * T < q[3]}
    ch = sorted(ch); diz('blocos', len(ch))
    with mp.get_context('fork').Pool(10) as p: n = p.map(fazer, ch, chunksize=8)
    n = np.array(n); diz('pronto', int((n > 0).sum()), 'arquivos', round(n.sum() / 1e6, 1), 'MB; maior', round(n.max() / 1e3), 'kB')
