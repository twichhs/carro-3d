# etapa G: encaixa cada radar na rua e no sentido certo
import pickle, sys, os, time, collections, math, json
import numpy as np, shapely
from shapely import STRtree
from comum_mapa import *
B, RAD, SAI, DATA = sys.argv[1:5]; t0 = time.time(); diz = lambda *a: print(round(time.time() - t0, 1), *a, flush=True)
LAT0, LON0 = -23.6, -46.65; f = math.radians(LAT0); MY = 111132.954 - 559.822 * math.cos(2 * f) + 1.175 * math.cos(4 * f); MX = 111412.84 * math.cos(f) - 93.5 * math.cos(3 * f) + 0.118 * math.cos(5 * f)
G = pickle.load(open(B + '/e_grafo.pkl', 'rb')); R = G['R']; E = [e for e in G['E'] if R[e[2]]['c'] <= 6 and not R[e[2]]['tunel'] or R[e[2]]['c'] <= 4]; ge = shapely.linestrings(np.vstack([e[3] for e in E]), indices=np.repeat(np.arange(len(E)), [len(e[3]) for e in E])); T_ = STRtree(ge); diz('malha', len(E))
brutos = [r for r in json.load(open(RAD)) if -24.07 <= r['lat'] <= -23.18 and -47.21 <= r['lon'] <= -45.69]; L = []
TIPO = {'fixed': 0, 'speed_bump': 1, 'speed_controller': 0, 'traffic_light': 2}
for r in brutos: L.append(((r['lon'] - LON0) * MX, (r['lat'] - LAT0) * MY, TIPO[r['type']], r['limit_light'] or 0, r['bearing'], r['source'], r['confidence']))
base = np.array([l[:2] for l in L]); ex = 0
for i, t, x, y in pickle.load(open(B + '/a_pontos.pkl', 'rb')):
    if t.get('highway') != 'speed_camera' or np.hypot(*(base - (x, y)).T).min() < 70: continue
    try: d = float(t.get('direction', ''))
    except ValueError: d = None
    try: lim = int(t.get('maxspeed', '0').split(';')[0])
    except ValueError: lim = 0
    L.append((x, y, 0, lim, d, 'osm', 'low')); ex += 1
diz('radares', len(brutos), 'a mais no mapa aberto', ex); S = []; c = collections.Counter(); dif = []
rumo = lambda d: math.degrees(math.atan2(d[0], d[1])) % 360
for x, y, tipo, lim, bear, fonte, conf in L:
    p = shapely.Point(x, y); ca = T_.query(p.buffer(38)); me = None
    for i in ca:
        a, b, k, q = E[i]; r = R[k]; d = ge[i].distance(p); s = ge[i].project(p); g = ge[i].interpolate(min(s + 4, ge[i].length)), ge[i].interpolate(max(0, s - 4)); h = rumo((g[0].x - g[1].x, g[0].y - g[1].y))
        if r['mao'] < 0: h = (h + 180) % 360
        ang = 0 if bear is None else abs((h - bear + 180) % 360 - 180); ang = min(ang, 180 - ang) if not r['mao'] and bear is not None else ang
        custo = d + r['c'] * 3.2 + (5 if r['lig'] else 0) + (0 if ang < 35 else 25 if ang < 60 else 60) + (0 if not lim or not r['lim'] or r['lim'] == lim else 4)
        if me is None or custo < me[0]: me = (custo, d, h, r, i, s)
    if me is None or me[0] > 75: c['sem rua'] += 1; continue
    _, d, h, r, i, s = me; q = ge[i].interpolate(s); dois = 1
    if r['mao']: dois = 0
    elif bear is not None: h = h if abs((h - bear + 180) % 360 - 180) < 90 else (h + 180) % 360; dois = 0
    c['sem limite' if not lim and not r['lim'] else 'limite da rua' if not lim else 'limite próprio'] += 1; c['dois sentidos' if dois else 'um sentido'] += 1; dif.append(d)
    S.append([round(q.x, 1), round(q.y, 1), round(h), dois, tipo, lim or r['lim'], 0 if conf == 'low' else 1, r['nome'] or r['ref'], fonte, round(x, 1), round(y, 1)])
# o mesmo radar repetido por fontes diferentes
S.sort(key=lambda s: (-s[6], s[8] != 'cetsp')); F = []
for s in S:
    if any(abs(s[0] - o[0]) + abs(s[1] - o[1]) < 45 and (s[3] or o[3] or abs((s[2] - o[2] + 180) % 360 - 180) < 50) and s[7] == o[7] for o in F): c['repetido'] += 1; continue
    F.append(s)
F.sort(key=lambda s: (s[0] // 2000, s[1])); json.dump({'data': DATA, 'radares': F}, open(SAI + '/radares.json', 'w'), ensure_ascii=False, separators=(',', ':')); diz(len(F), dict(c), 'distância até a rua', np.percentile(dif, [50, 90, 99]).round(1)); print(collections.Counter(s[8] for s in F))
