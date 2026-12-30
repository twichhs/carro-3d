# etapa C1: a pintura das ruas: linhas de faixa, bordas, retenção, pedestre, setas, palavras no chão, lombadas e zebrados
# Segue o manual brasileiro (Contran, volume IV): branco separa faixas do mesmo sentido, amarelo separa sentidos opostos.
# O que o OpenStreetMap não diz é deduzido: setas e "PARE" saem das ruas que se encontram e das conversões proibidas.
import collections, math, multiprocessing as mp, pickle, sys, time
import numpy as np, shapely
from comum_mapa import adensar, arrumar
B = sys.argv[1]; SO = [float(v) * 1000 for v in sys.argv[2].split(',')] if len(sys.argv) > 2 else None   # recorte em km: x0,y0,x1,y1
t0 = time.time(); diz = lambda *a: print(round(time.time() - t0, 1), *a, flush=True)

# tipos de linha (a ordem vale também no app, em bloco.ts)
FAIXA, FAIXA_RAPIDA, CHEIA, CONTINUIDADE, AMARELA, AMARELA_TRACEJADA, AMARELA_DUPLA, ONIBUS, CICLO, CICLOFAIXA, CICLOVIA, TRILHO = range(12)
# marcas no chão
PEDESTRE, LOMBADA, RETENCAO, SETA, PALAVRA = range(5)
PALAVRAS = ['PARE', 'ÔNIBUS', 'ESCOLA']          # e, de 1000 em diante, uma velocidade
ESQUERDA, FRENTE, DIREITA = 1, 2, 4
# placas
P_SEMAFORO, P_PARE, P_LIMITE, P_RUA, P_DESTINO = range(5)
MARGEM = .35                                       # da beirada do asfalto até a primeira faixa

R = pickle.load(open(B + '/b_ruas.pkl', 'rb'))
if SO: R = [r for r in R if r['xy'][:, 0].max() > SO[0] - 900 and r['xy'][:, 0].min() < SO[2] + 900 and r['xy'][:, 1].max() > SO[1] - 900 and r['xy'][:, 1].min() < SO[3] + 900]
diz('ruas', len(R))

def inteiro(v):
    try: return int(float(v))
    except (TypeError, ValueError): return None

MOVE = {'left': ESQUERDA, 'slight_left': ESQUERDA, 'sharp_left': ESQUERDA, 'through': FRENTE, 'right': DIREITA, 'slight_right': DIREITA, 'sharp_right': DIREITA}
def movimentos(v, n):
    """turn:lanes -> o que cada faixa pode fazer, da esquerda para a direita; None se não bate com o número de faixas"""
    if not v: return None
    q = [sum({MOVE.get(x, 0) for x in f.split(';')}) for f in v.split('|')]
    return q if len(q) == n else None

def de_onibus(t, n, sentido, dupla):
    """quais das n faixas de um sentido são de ônibus, da esquerda para a direita"""
    f = [False] * n
    for k in ('psv:lanes', 'bus:lanes'):
        v = t.get(k + sentido) or (t.get(k) if not dupla else None)
        if not v: continue
        v = v.split('|')
        if len(v) == n: f = [a or x == 'designated' or (x == 'yes' and 'designated' not in v and 'no' in v) for a, x in zip(f, v)]
    if any(f): return f
    if sentido != ':backward' and t.get('busway:right') in ('lane', 'yes') or t.get('busway') in ('lane', 'yes', 'designated') or t.get('busway:both') == 'lane' or sentido == ':backward' and t.get('busway:left') == 'lane': f[-1] = True
    if not dupla and t.get('busway:left') == 'lane': f[0] = True
    if not any(f):
        k = inteiro(t.get('lanes:bus' + sentido) or t.get('lanes:psv' + sentido) or (None if dupla and sentido else t.get('lanes:bus') or t.get('lanes:psv')))
        if k and k < n: f[-k:] = [True] * k
    return f if n > 1 else [False] * n

SEM_TINTA = {'unpaved', 'ground', 'dirt', 'sand', 'gravel', 'compacted', 'sett', 'cobblestone', 'unhewn_cobblestone', 'earth', 'grass', 'fine_gravel', 'paving_stones'}
NOS = collections.defaultdict(list)                # nó -> [(rua, posição do nó nela)]
for k, r in enumerate(R):
    t = r['et']
    if r['mao'] < 0:                                # daqui em diante a mão é sempre no sentido do desenho
        r['ids'], r['xy'], r['z'], r['no'] = r['ids'][::-1], r['xy'][::-1], r['z'][::-1], r['no'][::-1]; r['mao'] = 1; t = {a: b for a, b in t.items() if 'lanes' not in a or a == 'lanes'}
    r['alt_ok'] = bool(r['ponte'] or r['tunel']); r['P'], r['Z'], r['I'] = adensar(r)
    n = r['faixas']
    if r['mao']: r['nb'], r['nf'] = 0, n
    else:
        a, b = inteiro(t.get('lanes:forward')), inteiro(t.get('lanes:backward'))
        r['nf'], r['nb'] = (a, b) if a and b and a + b <= 9 else (n - n // 2, n // 2)
    n = max(1, r['nf'] + r['nb'])
    ciclo = lambda s: any(t.get(k) in ('lane', 'opposite_lane') for k in ('cycleway:' + s, 'cycleway:both')) or (s == 'right' or not r['mao']) and t.get('cycleway') == 'lane'
    r['ce'], r['cd'] = 1.7 * ciclo('left'), 1.7 * ciclo('right')
    acost = 2.4 if r['c'] <= 1 and not r['lig'] and r['mao'] and 'shoulder' in (t.get('cycleway:right'), t.get('cycleway')) or t.get('shoulder') in ('right', 'both') and r['c'] <= 1 else 0.
    r['w'] = (r['larg'] - 2 * MARGEM) / n          # largura de uma faixa
    r['esq'], r['dir'] = r['larg'] / 2 + r['ce'], r['larg'] / 2 + r['cd'] + acost; r['acost'] = acost
    r['tinta'] = t.get('lane_markings') != 'no' and t.get('surface') not in SEM_TINTA and not r['tunel']
    r['bus_f'], r['bus_b'] = de_onibus(t, r['nf'], '' if r['mao'] else ':forward', not r['mao']), de_onibus(t, r['nb'], ':backward', True) if r['nb'] else []
    if r['c'] == 7 and r['priv']: r['bus_f'], r['bus_b'] = [False] * r['nf'], [False] * r['nb']   # corredor separado: ele todo é de ônibus
    r['vira_f'] = movimentos(t.get('turn:lanes') if r['mao'] else t.get('turn:lanes:forward'), r['nf']); r['vira_b'] = movimentos(t.get('turn:lanes:backward'), r['nb'])
    r['S'] = np.r_[0, np.cumsum(np.hypot(*np.diff(r['P'], axis=0).T))]
    if r['serv'] != 2 and not (r['priv'] and r['serv']):
        for j, i in enumerate(r['ids'].tolist()): NOS[i].append((k, j))
# ---------- pistas lado a lado: as faixas estreitam até caberem no espaço que há entre uma pista e a outra ----------
# A largura vem do número de faixas; o espaço, da distância entre os traçados no mapa, que passam pelo meio de cada pista.
def apertar():
    ks = [k for k, r in enumerate(R) if r['mao'] and not r['serv'] and not r['priv'] and r['c'] <= 4 and not r['lig'] and r['S'][-1] > 10]
    if not ks: return
    G = np.array([shapely.LineString(R[k]['P']) for k in ks], dtype=object); A = shapely.STRtree(G); pts, quem, U, S_ = [], [], [], []
    for n, k in enumerate(ks):
        r = R[k]; L = r['S'][-1]; s = np.arange(5, L - 2, max(12., (L - 7) / 40)); i = np.clip(np.searchsorted(r['S'], s) - 1, 0, len(r['S']) - 2); u = np.diff(r['P'], axis=0)[i]
        U.append(u / np.maximum(np.hypot(*u.T), 1e-6)[:, None]); S_.append(s); quem.append(np.full(len(s), n))
    Q, U, S_ = np.concatenate(quem), np.vstack(U), np.concatenate(S_); P = shapely.get_coordinates(shapely.line_interpolate_point(G[Q], S_))
    a, b = A.query(shapely.points(P), predicate='dwithin', distance=26.); ok = Q[a] != b; a, b = a[ok], b[ok]; g = G[b]; comp = shapely.length(g); s = shapely.line_locate_point(g, shapely.points(P[a]))
    q = shapely.get_coordinates(shapely.line_interpolate_point(g, s)); v = shapely.get_coordinates(shapely.line_interpolate_point(g, np.minimum(comp, s + 2))) - shapely.get_coordinates(shapely.line_interpolate_point(g, np.maximum(0, s - 2))); v /= np.maximum(np.hypot(*v.T), 1e-6)[:, None]
    d = np.hypot(*(q - P[a]).T); cos = (v * U[a]).sum(1); lado = U[a][:, 0] * (q - P[a])[:, 1] - U[a][:, 1] * (q - P[a])[:, 0]; pega = lambda x: np.array([R[k][x] for k in ks], dtype=float); esq, dr, cam = pega('esq'), pega('dir'), pega('cam')
    ok = (np.abs(cos) > .985) & (cam[Q[a]] == cam[b]) & (s > .3) & (s < comp - .3); a, b, d, cos, lado = a[ok], b[ok], d[ok], cos[ok], lado[ok]
    dele = np.where(cos < 0, np.where(lado > 0, esq[b], dr[b]), np.where(lado > 0, dr[b], esq[b])); meu = np.where(lado > 0, esq[Q[a]], dr[Q[a]]); vao = np.where(cos < 0, .7, .4)
    # perto de onde as duas se juntam a distância vai a zero: aí não é aperto, é encontro
    ok = d > .6 * (meu + dele); falta = np.where(ok, meu + dele + vao - d, -9.); cabe = {}
    for n_lado, m in ((0, lado > 0), (1, lado <= 0)):
        f = np.full(len(P), -9.); np.maximum.at(f, a[m], falta[m]); cabe[n_lado] = f
        if not n_lado: par = np.zeros(len(P), bool); par[a[m & (cos < 0) & (d < meu + dele + 14)]] = True
    ini = np.r_[np.flatnonzero(np.r_[True, np.diff(Q) > 0]), len(Q)]; n_ap = km = 0
    for x, y in zip(ini[:-1], ini[1:]):
        r = R[ks[Q[x]]]; r['dupla_pista'] = bool(par[x:y].mean() > .5); ce, cd = (max(0., float(np.percentile(cabe[l][x:y], 65))) / 2 for l in (0, 1))
        if ce + cd < .1: continue
        n = r['nf']; e, dd = r['larg'] / 2 - ce, r['larg'] / 2 - cd; w = min(r['larg'], max(2 * min(e, dd), n * 2.7 + 2 * MARGEM)); nova_e = min(w / 2, e); nova_d = w - nova_e
        if cd > .05 and nova_d > dd: nova_d = max(dd, n * 1.2); nova_e = min(e, w - nova_d)
        w = nova_e + nova_d; r['esq'] += nova_e - r['larg'] / 2; r['dir'] += nova_d - r['larg'] / 2; r['w'] = (w - 2 * MARGEM) / n; r['larg'] = w; n_ap += 1; km += r['S'][-1] / 1000
    diz('pistas apertadas', n_ap, round(km), 'km')
apertar()
diz('sentidos e larguras')

# ---------- pontos com função: semáforo, travessia, lombada, pare ----------
SINAL, FAIXA_P, LOMBA, PARE = set(), {}, {}, {}
for i, t, x, y in pickle.load(open(B + '/a_pontos.pkl', 'rb')):
    if i not in NOS: continue
    h, c = t.get('highway'), t.get('crossing')
    if h == 'traffic_signals' and t.get('traffic_signals') not in ('no', 'blinker', 'blink_mode') or c == 'traffic_signals': SINAL.add(i)
    if h == 'crossing' and c not in ('unmarked', 'no', 'informal') and t.get('crossing:markings') != 'no': FAIXA_P[i] = 1
    if t.get('traffic_calming') in ('hump', 'bump', 'table', 'yes'): LOMBA[i] = 3.7 if t['traffic_calming'] != 'bump' else 1.6
    if h in ('stop', 'give_way'): PARE[i] = (h, t.get('direction'))
diz('semáforos', len(SINAL), 'faixas de pedestre', len(FAIXA_P), 'lombadas', len(LOMBA), 'pare', len(PARE))
# conversões proibidas: (nó, rua de onde vem) -> as que não pode pegar
PROIBE = collections.defaultdict(set)
for t, m in pickle.load(open(B + '/a_proib.pkl', 'rb')):
    v = t.get('restriction') or t.get('restriction:motorcar') or ''
    de = [x[1] for x in m if x[2] == 'from']; via = [x[1] for x in m if x[2] == 'via' and x[0] == 'n']; para = [x[1] for x in m if x[2] == 'to']
    if v.startswith('no_') and de and via and para: [PROIBE[(via[0], a)].update(para) for a in de]

util = lambda r: r['serv'] == 0 and not r['priv']
# faixa desenhada no mapa onde a calçada de um viaduto passa por cima da rua: na rua de baixo ela não existe
PONTES = [r for r in R if r['ponte'] and r['c'] <= 7 and r['Z'].max() > 3]; A_pontes = shapely.STRtree([shapely.LineString(r['P']) for r in PONTES])
def embaixo(p, u, r):
    for k in A_pontes.query(shapely.Point(p).buffer(12)):
        o = PONTES[k]; g = A_pontes.geometries[k]
        if o['id'] == r['id'] or o['cam'] <= r['cam'] or g.distance(shapely.Point(p)) > max(o['esq'], o['dir']): continue
        s = g.project(shapely.Point(p)); a, b = g.interpolate(max(0, s - 2)), g.interpolate(min(g.length, s + 2)); v = np.array([b.x - a.x, b.y - a.y])
        if abs(v @ u) < .7 * np.hypot(*v): return True
    return False
# um semáforo desenhado antes do cruzamento vale para o cruzamento seguinte
bracos = {i: sum((j > 0) + (j < len(R[k]['ids']) - 1) for k, j in v if util(R[k])) for i, v in NOS.items() if len(v) > 1}
cruza = lambda i: bracos.get(i, 0) >= 3
COM_SINAL = {i for i in SINAL if cruza(i)}
for i in SINAL - COM_SINAL:
    for k, j in NOS[i]:
        r = R[k]; s = r['S'][r['I']]
        for passo in ((1,) if r['mao'] else (1, -1)):
            q = j + passo
            while 0 <= q < len(s) and abs(s[q] - s[j]) < 42:
                n = int(r['ids'][q])
                if cruza(n): COM_SINAL.add(n); break
                q += passo
            else:
                # o cruzamento pode estar logo na rua seguinte
                f = int(r['ids'][-1 if passo > 0 else 0]); d = abs(s[-1 if passo > 0 else 0] - s[j])
                if d < 30:
                    for k2, j2 in NOS[f]:
                        r2 = R[k2]; s2 = r2['S'][r2['I']]
                        if k2 == k or r2['c'] > r['c'] + 1 or j2 not in (0, len(s2) - 1): continue
                        q2 = j2 + (1 if j2 == 0 else -1)
                        while 0 <= q2 < len(s2) and abs(s2[q2] - s2[j2]) + d < 42:
                            if cruza(int(r2['ids'][q2])): COM_SINAL.add(int(r2['ids'][q2])); break
                            q2 += 1 if j2 == 0 else -1
diz('cruzamentos com semáforo', len(COM_SINAL))

# ---------- eixos: ruas emendadas na continuação mais reta, para a pintura não recomeçar a cada trecho ----------
def rumo(k, fim, d=12.):
    """direção de saída da rua por uma das pontas, medida a uns 12 m dela"""
    P, S = R[k]['P'], R[k]['S']; L = S[-1]; a = min(d, L); s = L - a if fim else a; p = P[-1] if fim else P[0]
    v = np.array([np.interp(s, S, P[:, 0]), np.interp(s, S, P[:, 1])]) - p; return v / (np.hypot(*v) or 1)
pontas = collections.defaultdict(list)
for k, r in enumerate(R):
    if not (util(r) or r['c'] == 7 and r['priv']) or r['S'][-1] < .5: continue
    pontas[int(r['ids'][0])].append((k, 0)); pontas[int(r['ids'][-1])].append((k, 1))
LIGA = {}
for i, v in pontas.items():
    if len(v) < 2: continue
    d = [rumo(k, f) for k, f in v]; pares = []
    for a in range(len(v)):
        for b in range(a + 1, len(v)):
            (ka, fa), (kb, fb) = v[a], v[b]; ra, rb = R[ka], R[kb]
            if ka == kb or bool(ra['mao']) != bool(rb['mao']) or ra['mao'] and fa == fb or (ra['c'] == 7) != (rb['c'] == 7): continue
            reto = -float(d[a] @ d[b])
            if reto < .80: continue
            pares.append((reto + .3 * (ra['nome'] == rb['nome'] and ra['nome'] != '') + .15 * (ra['c'] == rb['c']) - .5 * (ra['lig'] != rb['lig']) - .1 * abs(ra['c'] - rb['c']), a, b))
    usados = set()
    for _, a, b in sorted(pares, reverse=True):
        if a in usados or b in usados: continue
        usados |= {a, b}; LIGA[v[a]] = v[b]; LIGA[v[b]] = v[a]
EIXOS = []; visto = set()
for k, r in enumerate(R):
    if k in visto or (k, 0) not in pontas[int(r['ids'][0])]: continue
    # volta até o começo do eixo e depois percorre
    a, f = k, 0; volta = {k}
    while (a, f) in LIGA:
        b, g = LIGA[(a, f)]
        if b in volta: break
        volta.add(b); a, f = b, 1 - g
    e = [(a, f == 1)]; visto.add(a); q = (a, 1 - f)     # (rua, ao contrário?)
    while q in LIGA:
        b, g = LIGA[q]
        if b in visto: break
        visto.add(b); e.append((b, g == 1)); q = (b, 1 - g)
    EIXOS.append(e)
diz('eixos', len(EIXOS), 'de', len(visto), 'ruas')
ONDE = {k: n for n, e in enumerate(EIXOS) for k, _ in e}

unit = lambda v: v / (np.hypot(*v) or 1)
def faixa_de(P, m):
    """o asfalto de um pedaço de rua: a linha com metade da largura para cada lado, sem ponta redonda"""
    return shapely.buffer(shapely.LineString(P), m, cap_style='flat', join_style='round', quad_segs=2)

def pintar(n):
    """tudo o que se pinta num eixo"""
    eixo = EIXOS[n]; linhas, marcas, extra, zebras, placas = [], [], [], [], []
    P, Z, trechos, nos = [], [], [], []; s0 = 0.
    for k, ao_contrario in eixo:
        r = R[k]; p, z, S, I, ids = r['P'], r['Z'], r['S'], r['I'], r['ids']; L = S[-1]
        esq, dir_, nb, nf, bf, bb, vf, vb, ce, cd = (r[x] for x in ('esq', 'dir', 'nb', 'nf', 'bus_f', 'bus_b', 'vira_f', 'vira_b', 'ce', 'cd'))
        if ao_contrario: p, z = p[::-1], z[::-1]; I = len(S) - 1 - I[::-1]; S = L - S[::-1]; ids = ids[::-1]; esq, dir_, nb, nf, bf, bb, vf, vb, ce, cd = dir_, esq, nf, nb, bb, bf, vb, vf, cd, ce
        pula = 1 if P else 0
        trechos.append({'r': r, 'k': k, 'de': s0, 'ate': s0 + L, 'esq': esq, 'dir': dir_, 'nb': nb, 'nf': nf, 'bf': bf, 'bb': bb, 'vf': vf, 'vb': vb, 'ce': ce, 'cd': cd, 'w': r['w'], 'ac': r['acost']})
        for j, i in enumerate(ids.tolist()):
            if j or not pula: nos.append((s0 + S[I[j]], i, len(trechos) - 1))
        P.append(p[pula:]); Z.append(z[pula:]); s0 += L
    P, Z = np.vstack(P), np.concatenate(Z); fica = np.r_[True, np.hypot(*np.diff(P, axis=0).T) > 1e-3]; P, Z = P[fica], Z[fica]
    if len(P) < 2: return None
    S = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; L = S[-1]
    for t in trechos: t['de'], t['ate'] = min(t['de'], L), min(t['ate'], L)
    R0 = min((t['r'] for t in trechos), key=lambda r: r['c']); classe = R0['c']; dupla = not trechos[0]['r']['mao']
    ponto = lambda s: np.stack([np.interp(s, S, P[:, 0]), np.interp(s, S, P[:, 1])], -1); alt = lambda s: np.interp(s, S, Z)
    def frente(s, d=1.5):
        a, b = ponto(max(0, s - d)), ponto(min(L, s + d)); return unit(b - a)
    trecho_em = lambda s: next((t for t in trechos if s <= t['ate'] + 1e-6), trechos[-1])
    # ---------- transições: onde muda o número de faixas, a pista alarga aos poucos no lado mais estreito ----------
    rampas = []                                    # (de, até, trecho estreito, trecho largo, o largo vem depois?)
    for a, b in zip(trechos[:-1], trechos[1:]):
        la, lb = a['esq'] + a['dir'], b['esq'] + b['dir']
        if abs(a['esq'] - b['esq']) + abs(a['dir'] - b['dir']) < .3 and a['nf'] == b['nf'] and a['nb'] == b['nb']: continue
        c = min(30., max(12., 7 * abs(la - lb)))
        if la <= lb: rampas.append((a['ate'] - min(c, .6 * (a['ate'] - a['de'])), a['ate'], a, b, True))
        else: rampas.append((b['de'], b['de'] + min(c, .6 * (b['ate'] - b['de'])), b, a, False))
    def valor(s, f):
        """uma medida que é f(trecho) em cada trecho e muda aos poucos nas rampas"""
        s = np.atleast_1d(s); v = np.empty(len(s))
        for i, q in enumerate(s):
            t = trecho_em(q); v[i] = f(t)
            for de, ate, est, lar, depois in rampas:
                if de <= q <= ate and t is est and ate > de: u = (q - de) / (ate - de); u = u if depois else 1 - u; u = u * u * (3 - 2 * u); v[i] += (f(lar) - f(est)) * u; break
        return v
    normais = None
    def normal(s):
        """para a esquerda de quem anda no eixo, já com a folga das quinas"""
        nonlocal normais
        if normais is None:
            u = np.diff(P, axis=0); u /= np.hypot(*u.T)[:, None]; a, b = np.vstack([u[:1], u]), np.vstack([u, u[-1:]]); m = a + b; q = np.maximum(.5, (m * m).sum(1) / 2); normais = np.c_[-m[:, 1] / q, m[:, 0] / q]
        return np.stack([np.interp(s, S, normais[:, 0]), np.interp(s, S, normais[:, 1])], -1)
    def ao_lado(de, ate, desvio):
        """uma linha paralela ao eixo; desvio(s) em metros, positivo para a esquerda. Devolve pontos (x, y, altura)"""
        s = np.unique(np.r_[de, S[(S > de + .05) & (S < ate - .05)], ate, [q for a, b, *_ in rampas for q in np.linspace(a, b, 5) if de < q < ate]])
        q = ponto(s) + normal(s) * desvio(s)[:, None]
        # na curva fechada, a linha de dentro não pode voltar para trás
        if len(q) > 2:
            u = ponto(np.minimum(L, s + .5)) - ponto(np.maximum(0, s - .5)); bom = [0]
            for i in range(1, len(q)):
                if (q[i] - q[bom[-1]]) @ u[i] > .02: bom.append(i)
            q, s = q[bom], s[bom]
        return np.c_[q, alt(s)] if len(q) > 1 else None
    for de, ate, est, lar, depois in rampas:
        if ate - de < 1 or lar['esq'] + lar['dir'] - est['esq'] - est['dir'] < .2: continue
        s = np.linspace(de, ate, 6); a, b = ponto(s) + normal(s) * valor(s, lambda t: t['esq'])[:, None], ponto(s) - normal(s) * valor(s, lambda t: t['dir'])[:, None]
        if np.abs(alt(s)).max() < .05: extra += [(shapely.Polygon([a[i], a[i + 1], b[i + 1], b[i]]).buffer(.02), est['r']['c']) for i in range(5)]
    # ---------- quem encontra este eixo ----------
    cortes = []; vizinhas = []                     # vizinhas: (rua, posição do nó, sai quase paralela?, vem de que lado)
    do_eixo = {k for k, _ in eixo}
    for s, i, q in nos:
        meu = trecho_em(s); r = meu['r']; u = frente(s, 4.); outros = []
        for k, j in NOS[i]:
            o = R[k]
            if o['serv'] or o['priv'] and o['c'] != 7: continue
            if k in do_eixo:
                # o próprio eixo passando de novo por aqui (retorno, trevo) conta como outra rua
                if any(abs(s - s2) > 12 and i2 == i for s2, i2, _ in nos): pass
                else: continue
            if k in do_eixo: continue
            p, ss, jj = o['P'], o['S'], o['I'][j]
            for passo in (-1, 1):
                if not 0 <= jj + passo < len(p): continue
                a = ss[jj] + passo * 10; v = unit(np.array([np.interp(a, ss, p[:, 0]), np.interp(a, ss, p[:, 1])]) - p[jj]); c = float(u @ v); x = float(u[0] * v[1] - u[1] * v[0])
                outros.append((k, j, passo, c, x))
        if not outros: continue
        w = meu['esq'] + meu['dir']; d = 0.; forte = False; giros = []; nomes = set()
        for k, j, passo, c, x in outros:
            o = R[k]; quase = abs(c) > .77 and (o['mao'] or o['lig']) and bool(r['mao'])
            vizinhas.append((k, j, passo, s, quase, x, c)); lado = -1 if x < 0 else 1
            sai = not o['mao'] or passo > 0; entra = not o['mao'] or passo < 0
            giros.append((k, lado, sai, entra, c, quase))
            if quase: continue
            nomes.add(o['nome']); sn = max(.45, abs(x)); d = max(d, min(26., (o['esq'] + o['dir']) / 2 / sn + w / 2 * abs(c) / sn + 1.))
            forte |= o['c'] <= 4 and o['c'] <= r['c'] + 1 or o['c'] < r['c']
        if r['c'] <= 1 and not r['lig'] and i not in COM_SINAL: forte = False      # via expressa: quem chega é que para, as faixas seguem
        fim = s < .5 or s > L - .5
        if d: cortes.append({'s': s, 'a': s - d, 'b': s + d, 'i': [i], 'sinal': i in COM_SINAL, 'forte': forte or i in COM_SINAL, 'giros': giros, 'nomes': nomes, 'fim': fim, 'menor': min(R[k]['c'] for k, _, _, _, _, q in ((g[0], 0, 0, 0, 0, g[5]) for g in giros) if not q), 'nos': [s]})
    # duas pistas da mesma avenida são um cruzamento só
    juntos = []
    for c in cortes:
        a = juntos[-1] if juntos else None
        if a and (c['a'] - a['b'] < 14 or c['a'] - a['b'] < 45 and a['nomes'] & c['nomes'] - {''}) and (a['forte'] and c['forte']):
            a['b'] = max(a['b'], c['b']); a['i'] += c['i']; a['sinal'] |= c['sinal']; a['giros'] += c['giros']; a['nomes'] |= c['nomes']; a['fim'] |= c['fim']; a['menor'] = min(a['menor'], c['menor']); a['nos'] += c['nos']
        else: juntos.append(c)
    cortes = juntos
    # ---------- faixas de pedestre e lombadas ----------
    pedestres = []
    fundo = 4. if classe <= 3 else 3.
    for s, i, q in nos:
        t = trecho_em(s)
        if i in LOMBA and np.abs(alt(s)) < 3 and not t['r']['tunel']: marcas.append((LOMBADA, *ponto(s), float(alt(s)), math.atan2(*frente(s)[::-1]), t['esq'], t['dir'], LOMBA[i], 0))
        if i not in FAIXA_P or t['r']['tunel'] or i not in SINAL and (t['r']['c'] <= 1 and not t['r']['lig'] or embaixo(ponto(s), frente(s), t['r'])): continue
        for c in cortes:                           # em cima do cruzamento não cabe: vai para a beirada dele
            for m in c['nos']:
                if s != m and c['a'] < s < c['b'] and abs(s - m) < 14:
                    alvo = c['a'] - fundo / 2 + .6 if s < min(c['nos']) else c['b'] + fundo / 2 - .6 if s > max(c['nos']) else s
                    if abs(alvo - s) < 6: s = alvo
        if not fundo / 2 < s < L - fundo / 2 or any(abs(s - x) < 5 for x, _ in pedestres): continue
        pedestres.append((s, i in SINAL)); marcas.append((PEDESTRE, *ponto(s), float(alt(s)), math.atan2(*frente(s)[::-1]), t['esq'] - .3, t['dir'] - .3, fundo, 0))
    pedestres.sort()
    # ---------- até onde as linhas vão em cada cruzamento, e onde se para ----------
    buracos = []; paradas = []                     # (posição, sentido, com sinal?, corte)
    pinta = [t['r']['tinta'] and (t['r']['c'] <= 5 or t['r']['c'] == 7) for t in trechos]
    for c in cortes:
        a, b = c['a'], c['b']
        for s, _ in pedestres:
            if c['a'] - 13 < s < min(c['nos']): a = min(a, s - fundo / 2 - 1.5)
            if max(c['nos']) < s < c['b'] + 13: b = max(b, s + fundo / 2 + 1.5)
        c['pa'], c['pb'] = a, b
        # quem chega de uma rua menor numa maior, sem semáforo, encontra um PARE
        minha = trecho_em(c['s'])['r']['c']; cede = not c['sinal'] and c['menor'] <= 4 and minha > c['menor'] and not trecho_em(c['s'])['r']['lig']
        marcado = [(i, s) for s, i, _ in nos if i in PARE and c['a'] - 22 < s < c['b'] + 22]
        if c['forte'] or cede: buracos.append((a, b))
        for sentido, em in ((1, a), (-1, b)):
            if sentido < 0 and not dupla or not .5 < em < L - .5: continue
            p = any((s < c['s']) == (sentido > 0) for i, s in marcado)
            if c['sinal'] or cede or p: paradas.append((em, sentido, 'sinal' if c['sinal'] else 'pare', c, p))
    for s, sinal in pedestres:
        if any(a - .1 < s < b + .1 for a, b in buracos): continue
        a, b = s - fundo / 2 - 1.5, s + fundo / 2 + 1.5; buracos.append((a, b))
        if sinal: paradas += [(em, sentido, 'sinal', None, False) for sentido, em in ((1, a), (-1, b)) if (sentido > 0 or dupla) and .5 < em < L - .5]
    buracos = sorted((max(0, a), min(L, b)) for a, b in buracos); vaos = []; q = 0.
    for a, b in buracos:
        if a - q > (9 if q > 0 else 3): vaos.append((q, a))
        q = max(q, b)
    if L - q > (9 if q > 0 else 3): vaos.append((q, L))
    if not buracos: vaos = [(0., L)]
    # ---------- vizinhas quase paralelas: por ali se entra e se sai ----------
    meu_chao = None; bandas = []
    for k, j, passo, s, quase, x, c in vizinhas:
        if quase and R[k]['mao'] and c * passo < 0: continue
        o = R[k]; p, ss, jj = o['P'], o['S'], o['I'][j]; a, b = (ss[jj], min(ss[-1], ss[jj] + 170)) if passo > 0 else (max(0, ss[jj] - 170), ss[jj])
        if b - a < 1: continue
        m = (ss > a) & (ss < b); t = np.r_[a, ss[m], b]; g = np.stack([np.interp(t, ss, p[:, 0]), np.interp(t, ss, p[:, 1])], 1); bandas.append((faixa_de(g, (o['esq'] + o['dir']) / 2), quase, k, s, x, g))
    ponta_presa = [any(b[1] and abs(b[3] - e) < .5 and (R[b[2]]['c'], R[b[2]]['lig']) <= (classe, True) and ONDE.get(b[2]) != n and not EIXO_ACABA(b[2], b[3], e) for b in bandas) for e in (0., L)]
    principal = shapely.union_all([b[0] for b in bandas if b[1] and (b[3] < .5 and ponta_presa[0] or b[3] > L - .5 and ponta_presa[1])]) if any(ponta_presa) else None
    # ---------- as linhas ----------
    def por(tipo, de, ate, desvio):
        if ate - de < 2.5: return
        q = ao_lado(de, ate, desvio)
        if q is None: return
        if principal is None: linhas.append((tipo, q, 0.)); return
        # onde este eixo ainda está em cima da pista principal, a pintura é a dela
        g = shapely.LineString(q).difference(principal)
        for l in getattr(g, 'geoms', [g]):
            if l.geom_type == 'LineString' and l.length > 4: c = shapely.get_coordinates(l, include_z=True); linhas.append((tipo, np.c_[c[:, :2], np.nan_to_num(c[:, 2])], 0.))
    dentro = lambda de, ate: [(max(de, a), min(ate, b)) for a, b in vaos if min(ate, b) - max(de, a) > 2.5]
    freia = [(em, sentido) for em, sentido, tipo, c, p in paradas if tipo == 'sinal']
    def tracejar(cheia, tracejada, de, ate, desvio, sentido):
        """tracejada no caminho, contínua nos últimos metros antes da retenção"""
        for a, b in dentro(de, ate):
            corte = next((em for em, x in freia if x == sentido and abs(em - (b if sentido > 0 else a)) < .6), None); c = min(22., .4 * (b - a))
            if corte is None: por(tracejada, a, b, desvio)
            elif sentido > 0: por(tracejada, a, b - c, desvio); por(cheia, b - c, b, desvio)
            else: por(cheia, a, a + c, desvio); por(tracejada, a + c, b, desvio)
    # linhas entre faixas: cada uma acompanha a mesma faixa de um trecho para o outro
    def correr(lado):
        """lado 1: faixas de quem segue o eixo; -1: de quem vem. Cada linha é uma lista de (trecho, número, tipo)"""
        num = 'nf' if lado > 0 else 'nb'; bus = 'bf' if lado > 0 else 'bb'; vivas = {}; prontas = []
        for i, t in enumerate(trechos):
            m = t[num]; novas = {}
            for f in range(1, m):
                a, b = (t[bus][f - 1], t[bus][f]) if t[bus] else (False, False); novas[f] = (i, f, 'bus' if a != b else 'faixa')
            if not pinta[i]: novas = {}
            soma = 0
            if i and t[num] != trechos[i - 1][num] and not dupla:
                # a faixa a mais nasce do lado por onde alguém entra ou sai; sem pista disso, da direita
                s = t['de']; lados = [x for k, j, passo, q, quase, x, c in vizinhas if quase and abs(q - s) < 3]
                if lados and all(x > 0 for x in lados) or (t['vf'] or trechos[i - 1]['vf'] or [0])[0] == ESQUERDA and not lados: soma = t[num] - trechos[i - 1][num]
            depois = {}
            for f, x in novas.items():
                l = vivas.pop(f - soma, None)
                if l is None: l = []
                l.append(x); depois[f] = l
            prontas += list(vivas.values()); vivas = depois
        return prontas + list(vivas.values())
    meio = lambda t: t['esq'] - t['ce'] - MARGEM - t['nb'] * t['w']      # a divisa dos sentidos
    for lado in (1, -1) if dupla else (1,):
        for l in correr(lado):
            i = 0
            while i < len(l):
                j = i
                while j + 1 < len(l) and l[j + 1][2] == l[i][2]: j += 1
                num = {id(trechos[x[0]]): x[1] for x in l}; ult = l[-1][1]; pri = l[0][1]
                desvio = lambda s, num=num, pri=pri: valor(s, lambda t: meio(t) - lado * num.get(id(t), pri) * t['w'])
                de, ate = trechos[l[i][0]]['de'], trechos[l[j][0]]['ate']; rapida = R0['c'] <= 1 and not R0['lig']
                if l[i][2] == 'bus': [por(ONIBUS, a, b, desvio) for a, b in dentro(de, ate)]
                else: tracejar(CHEIA, FAIXA_RAPIDA if rapida else FAIXA, de, ate, desvio, lado)
                i = j + 1
    if dupla:
        for i, t in enumerate(trechos):
            if not pinta[i] or t['nb'] + t['nf'] < 2: continue
            c = t['r']['c']; cheia = AMARELA_DUPLA if c <= 3 or t['nb'] + t['nf'] > 2 else AMARELA
            for a, b in dentro(t['de'], t['ate']):
                if c <= 3 or t['nb'] + t['nf'] > 2: por(cheia, a, b, lambda s: valor(s, meio))
                else:
                    k = min(18., .4 * (b - a)); pa, pb = (any(abs(em - x) < .6 for em, *_ in paradas) for x in (a, b))
                    if pa: por(cheia, a, a + k, lambda s: valor(s, meio))
                    por(AMARELA_TRACEJADA, a + k * pa, b - k * pb, lambda s: valor(s, meio))
                    if pb: por(cheia, b - k, b, lambda s: valor(s, meio))
    # ciclofaixa: a divisa com os carros
    for i, t in enumerate(trechos):
        for k, sinal in (('ce', 1), ('cd', -1)):
            if t[k]:
                for a, b in dentro(t['de'], t['ate']):
                    por(CICLOFAIXA, a, b, lambda s, k=k, sinal=sinal: valor(s, lambda t: sinal * ((t['esq'] if sinal > 0 else t['dir'] - t['ac']) - (t[k] or 0.) / 2 - .05)))
                    por(CICLO, a, b, lambda s, k=k, sinal=sinal: valor(s, lambda t: sinal * ((t['esq'] if sinal > 0 else t['dir'] - t['ac']) - (t[k] or 0.) )))
    # bordas: nas vias rápidas, nas alças e nas avenidas de pista dupla; onde alguém entra ou sai viram linha de continuidade
    com_borda = [p and bool(t['r']['mao']) and (t['r']['c'] <= 1 or t['r']['lig'] and t['r']['c'] <= 3 or t['nf'] >= 2 and (t['r']['c'] == 2 or t['r']['c'] <= 4 and t['r'].get('dupla_pista'))) for p, t in zip(pinta, trechos)]
    if any(com_borda):
        abre = shapely.union_all([b[0] for b in bandas if b[1]]) if any(b[1] for b in bandas) else None
        fecha = shapely.union_all([b[0].buffer(1.2) for b in bandas if not b[1]]) if any(not b[1] for b in bandas) else None
        i = 0
        while i < len(trechos):
            if not com_borda[i]: i += 1; continue
            j = i
            while j + 1 < len(trechos) and com_borda[j + 1]: j += 1
            for a, b in dentro(trechos[i]['de'], trechos[j]['ate']):
                for f in (lambda t: t['esq'] - t['ce'] - .22, lambda t: -(t['dir'] - t['cd'] - t['ac'] - .22)):
                    q = ao_lado(a, b, lambda s, f=f: valor(s, f))
                    if q is None: continue
                    g = shapely.LineString(q)
                    if principal is not None: g = g.difference(principal)
                    if fecha is not None: g = g.difference(fecha)
                    partes = [(CHEIA, g if abre is None else g.difference(abre))]
                    if abre is not None: partes.append((CONTINUIDADE, shapely.line_merge(g.intersection(abre)) if g.intersects(abre) else None))
                    for tipo, h in partes:
                        for l in getattr(h, 'geoms', [h]) if h is not None else []:
                            if l.geom_type == 'LineString' and l.length > (3 if tipo == CHEIA else 6): c = shapely.get_coordinates(l, include_z=True); linhas.append((tipo, np.c_[c[:, :2], np.nan_to_num(c[:, 2])], 0.))
            i = j + 1
    # ---------- o nome da rua que cruza, na esquina à direita de quem chega ----------
    meu_nome = {t['r']['nome'] for t in trechos}
    for c in cortes:
        nomes = sorted(c['nomes'] - meu_nome - {''}, key=len)[:2]
        if not nomes or trecho_em(c['s'])['r']['tunel']: continue
        for sentido, em in ((1, c['a']), (-1, c['b'])):
            if sentido < 0 and not dupla: continue
            em = min(max(em, .2), L - .2); t = trecho_em(em)
            if sentido > 0 and c['a'] < 1 or sentido < 0 and c['b'] > L - 1: continue
            placas.append((P_RUA, *(ponto(em) + normal(em) * (-(t['dir'] + 1.2) if sentido > 0 else t['esq'] + 1.2)), float(alt(em)), math.atan2(*frente(em)[::-1]) + (0 if sentido > 0 else math.pi), ' / '.join(nomes)))
    for k, j, passo, s, quase, x, c in vizinhas:
        o = R[k]; texto = o['dest'] or o['et'].get('destination:street', '')
        if not quase or passo < 0 or not texto or not o['mao'] or c < 0 or classe > 3: continue
        em = max(.2, s - 12); t = trecho_em(em); texto = ', '.join(v for v in (w.strip() for w in texto.replace('|', ';').split(';')[:3]) if v and v != 'none')
        if texto and not t['r']['tunel']: placas.append((P_DESTINO, *(ponto(em) + normal(em) * (t['esq'] + 1.5 if x > 0 else -(t['dir'] + 1.5))), float(alt(em)), math.atan2(*frente(em)[::-1]), ('< ' if x > 0 else '> ') + arrumar(texto)))
    # ---------- retenção, setas e palavras ----------
    def por_marca(tipo, s, desvio, larg, comp, sentido, extra_=0):
        g = math.atan2(*frente(s)[::-1]) + (0 if sentido > 0 else math.pi); marcas.append((tipo, *(ponto(s) + normal(s) * desvio), float(alt(s)), g, larg / 2, larg / 2, comp, extra_))
    def livre(s, sentido, falta):
        """há asfalto só deste eixo nos próximos metros para trás?"""
        a, b = (s - falta, s) if sentido > 0 else (s, s + falta); return a > 1 and b < L - 1 and not any(x < b and y > a for x, y in buracos if not (abs(x - s) < .2 or abs(y - s) < .2))
    for em, sentido, tipo, c, marcado in paradas:
        t = trecho_em(em - sentido * .5); m = float(valor(em, meio)[0]); n_ = t['nf'] if sentido > 0 else t['nb']
        if dupla and n_ < 1 or t['r']['tunel']: continue
        a, b = (m, -(t['dir'] - t['cd'] - t['ac'] - .3)) if sentido > 0 else (t['esq'] - t['ce'] - .3, m)
        if not dupla: a = t['esq'] - t['ce'] - .3
        if t['r']['tinta'] and a - b > 1.5: por_marca(RETENCAO, em - sentido * .3, (a + b) / 2, a - b - .1, .4, sentido)
        borda = ponto(em) + normal(em) * (-(t['dir'] + 1.) if sentido > 0 else t['esq'] + 1.); g = math.atan2(*frente(em)[::-1]) + (0 if sentido > 0 else math.pi)
        if tipo == 'sinal': placas.append((P_SEMAFORO, *borda, float(alt(em)), g, ''))
        elif marcado: placas.append((P_PARE, *borda, float(alt(em)), g, ''))
        if not t['r']['tinta']: continue
        if tipo == 'pare':
            if livre(em, sentido, 9): por_marca(PALAVRA, em - sentido * 4.2, (a + b) / 2, min(2.6, (a - b) * .8), 2.6, sentido, 0)
            continue
        bus = t['bf'] if sentido > 0 else t['bb']; vira = t['vf'] if sentido > 0 else t['vb']
        if classe > 4 or n_ < 1: continue
        if not vira:
            if not c or n_ < 2: continue
            # o que dá para fazer neste cruzamento, vindo por aqui
            minha = t['r']['id']; pode = 0; segue = not (em > L - 30 and c['fim'] and sentido > 0 or em < 30 and c['fim'] and sentido < 0)
            for k, lado, sai, entra, cs, quase in c['giros']:
                if not sai or quase or any(R[k]['id'] in PROIBE.get((i, minha), ()) for i in c['i']) or R[k]['c'] > 6: continue
                if abs(cs) < .85: pode |= ESQUERDA if lado * sentido > 0 else DIREITA
            faz = [FRENTE if segue else 0] * n_; vale = [f for f in range(n_) if not (bus and bus[f])]
            if not vale: continue
            if pode & ESQUERDA: faz[vale[0]] |= ESQUERDA
            if pode & DIREITA: faz[vale[-1]] |= DIREITA
            if not segue:
                for f in vale: faz[f] = faz[f] or (ESQUERDA if pode & ESQUERDA and (f < n_ / 2 or not pode & DIREITA) else DIREITA if pode & DIREITA else 0)
            vira = faz
        for recuo in (5.5, 34.):
            if not livre(em, sentido, recuo + 8): break
            s = em - sentido * recuo; mm = float(valor(s, meio)[0])
            for f in range(n_):
                if vira[f] and not (bus and bus[f]): por_marca(SETA, s, mm - sentido * (f + .5) * t['w'], 1.5, 5., sentido, vira[f])
    # setas onde o mapa diz as faixas e não há cruzamento: saídas das vias rápidas
    for t in trechos:
        if not t['vf'] or not pinta[0] and t['r']['c'] > 5 or any(abs(em - t['ate']) < 40 and x > 0 for em, x, *_ in paradas): continue
        for s in np.arange(t['ate'] - 9, t['de'] + 8, -75.):
            if any(a - 8 < s < b + 3 for a, b in buracos): continue
            for f, v in enumerate(t['vf']):
                if v: por_marca(SETA, s, float(valor(s, meio)[0]) - (f + .5) * t['w'], 1.6, 6.5, 1, v)
    # ÔNIBUS na faixa dele, a cada 110 m
    for t in trechos:
        for bus, sentido in ((t['bf'], 1), (t['bb'], -1)):
            for f, eh in enumerate(bus):
                if not eh or not t['r']['tinta']: continue
                for a, b in dentro(t['de'], t['ate']):
                    q = np.arange(a + 14, b - 10, 110.) if sentido > 0 else np.arange(b - 14, a + 10, -110.)
                    for s in q: por_marca(PALAVRA, s, float(valor(s, meio)[0]) - sentido * (f + .5) * t['w'], 2.7, 2.6, sentido, 1)
    # o limite pintado no chão e na placa, onde ele muda
    antes = 0
    for t in trechos if classe <= 4 else []:
        v = t['r']['lim']
        if not v or v == antes or t['r']['lig'] or t['ate'] - t['de'] < 25: antes = v or antes; continue
        s = t['de'] + min(18., (t['ate'] - t['de']) / 2); antes = v
        if any(a - 6 < s < b + 6 for a, b in buracos): continue
        if not t['r']['tunel']: placas.append((P_LIMITE, *(ponto(s) - normal(s) * (t['dir'] + 1.)), float(alt(s)), math.atan2(*frente(s)[::-1]), str(v)))
        if t['r']['c'] <= 2 and t['r']['tinta'] and t['r']['mao']:
            for f in range(t['nf']):
                if not (t['bf'] and t['bf'][f]): por_marca(PALAVRA, s + 6, float(valor(s + 6, meio)[0]) - (f + .5) * t['w'], 1.9, 2.6, 1, 1000 + v)
    # ---------- zebrado: o bico entre a pista principal e a que entra ou sai ----------
    for g, quase, k, s, x, l in bandas:
        o = R[k]
        if not quase or not (o['lig'] or o['c'] <= 2) or classe > 3 or (o['c'], o['lig'], k) < (classe, R0['lig'], eixo[0][0]) or abs(alt(s)) > .05 or np.abs(o['Z']).max() > 4: continue
        a, b = max(0, s - 95), min(L, s + 95); t = trecho_em(s); m = (S > a) & (S < b); eu = faixa_de(np.vstack([ponto(a)[None], P[m], ponto(b)[None]]), (t['esq'] + t['dir']) / 2)
        u = shapely.union_all([eu, g]); vao = u.buffer(1.5, quad_segs=2).buffer(-1.5, quad_segs=2).difference(u.buffer(.02))
        for p in getattr(vao, 'geoms', [vao]):
            if p.geom_type != 'Polygon' or p.area < 5 or p.distance(eu) > .3 or p.distance(g) > .3: continue
            c = p.centroid
            if math.hypot(c.x - ponto(s)[0], c.y - ponto(s)[1]) < 90: zebras.append((p.simplify(.08), math.atan2(*frente(float(np.clip(s + (1 if (l[-1] - l[0]) @ frente(s) > 0 else -1) * 20, 0, L)))[::-1]))); extra.append((p.buffer(.05), classe))
    return linhas, marcas, extra, zebras, placas

def EIXO_ACABA(k, s, e):
    """a rua k também termina neste nó? Então nenhuma das duas é a principal"""
    return False

def lote(ns):
    saida = [[], [], [], [], []]; erros = []
    for n in ns:
        try: x = pintar(n)
        except Exception as e: erros.append((n, R[EIXOS[n][0][0]]['id'], repr(e))); continue
        if x: [a.extend(b) for a, b in zip(saida, x)]
    return saida, erros
if __name__ == '__main__':
    ordem = np.random.default_rng(1).permutation(len(EIXOS)).tolist(); tudo = [[], [], [], [], []]; erros = []
    with mp.get_context('fork').Pool(10) as p:
        for s, e in p.imap_unordered(lote, [ordem[i:i + 150] for i in range(0, len(ordem), 150)]): [a.extend(b) for a, b in zip(tudo, s)]; erros += e
    linhas, marcas, extra, zebras, placas = tudo
    diz('linhas', len(linhas), collections.Counter(l[0] for l in linhas)); diz('marcas', len(marcas), collections.Counter(m[0] for m in marcas)); diz('asfalto a mais', len(extra), 'zebrados', len(zebras), 'placas', collections.Counter(p[0] for p in placas)); diz('erros', len(erros), erros[:6])
    ruas = [{k: r[k] for k in ('id', 'c', 'lig', 'serv', 'priv', 'mao', 'ponte', 'tunel', 'cam', 'larg', 'w', 'nf', 'nb', 'bus_f', 'bus_b', 'esq', 'dir', 'ce', 'cd', 'P', 'Z')} for r in R]
    pickle.dump({'linhas': linhas, 'marcas': marcas, 'extra': extra, 'zebras': zebras, 'placas': placas, 'ruas': ruas}, open(B + '/c_pintura.pkl', 'wb'), 5); diz('pronto')
