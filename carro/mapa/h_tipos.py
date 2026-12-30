# etapa H: o que cada radar da CET multa (velocidade, avanço de sinal ou os dois), pela lista da Prefeitura
import collections, csv, json, math, re, sys
RADARES, CET = sys.argv[1:3]
LAT0, LON0 = -23.6, -46.65; f = math.radians(LAT0); MY = 111132.954 - 559.822 * math.cos(2 * f) + 1.175 * math.cos(4 * f); MX = 111412.84 * math.cos(f) - 93.5 * math.cos(3 * f) + 0.118 * math.cos(5 * f)
locais = []
for r in csv.DictReader(open(CET, encoding='utf-8-sig')):
    if r['DESATIVAÇÃO'].strip(): continue
    try: x, y = (float(r['LONGITUDE']) - LON0) * MX, (float(r['LATITUDE']) - LAT0) * MY
    except ValueError: continue
    locais.append((x, y, set(re.split(r'[;,\s]+', r['ENQUADRAMENTO'].strip()))))
d = json.load(open(RADARES)); c = collections.Counter()
for r in d['radares']:
    if r[8] != 'cetsp': continue
    # r[9], r[10]: a posição original, antes de encostar na rua
    multa = set().union(*(m for x, y, m in locais if math.hypot(x - r[9], y - r[10]) < 3))
    if not multa & {'A', 'V'}: c['sem informação'] += 1; continue
    r[4] = 3 if {'A', 'V'} <= multa else 2 if 'A' in multa else 0
    if r[4] == 2: r[5] = 0 # não mede velocidade: não há limite para avisar
    c[['velocidade', '', 'só avanço de sinal', 'velocidade e avanço de sinal'][r[4]]] += 1
json.dump(d, open(RADARES, 'w'), ensure_ascii=False, separators=(',', ':')); print(dict(c))
