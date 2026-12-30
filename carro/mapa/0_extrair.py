# separa a Grande São Paulo do mapa do Sudeste e guarda num formato rápido de ler
# uso: 0_extrair.py <sudeste.osm.pbf> <pasta de saída>
import sys, time, pickle, array
import osmium
O, S, L, N = -47.21, -24.07, -45.69, -23.18
E7 = 10_000_000
o, s, l, n_ = (int(v * E7) for v in (O, S, L, N))
t0 = time.time()
diz = lambda *a: print(round(time.time() - t0), 's', *a, flush=True)
CHAVES = ('building', 'building:part', 'highway', 'natural', 'waterway', 'landuse', 'leisure', 'amenity', 'railway', 'aeroway', 'place', 'man_made', 'tourism', 'shop', 'traffic_calming', 'historic', 'bridge:support', 'office', 'barrier', 'traffic_sign', 'area:highway', 'road_marking')
# 1) relações: áreas com furos, proibições de conversão
rel = []; membros = set()
for r in osmium.FileProcessor(sys.argv[1], osmium.osm.RELATION):
    t = dict(r.tags); k = t.get('type')
    if k in ('multipolygon', 'building') and any(c in t for c in CHAVES): pass
    elif k and k.startswith('restriction'): pass
    else: continue
    m = [(x.type, x.ref, x.role) for x in r.members]
    rel.append((r.id, t, m))
    if k in ('multipolygon', 'building'): membros.update(x[1] for x in m if x[0] == 'w')
diz('relações', len(rel), 'membros', len(membros))
# 2) nós com nome ou função, e caminhos
nos = []; cam = []; soltos = {}
for x in osmium.FileProcessor(sys.argv[1], osmium.osm.NODE | osmium.osm.WAY).with_locations('flex_mem').with_filter(osmium.filter.KeyFilter(*CHAVES)):
    if x.is_node():
        a, b = x.location.x, x.location.y
        if o <= a <= l and s <= b <= n_: nos.append((x.id, dict(x.tags), a, b))
        continue
    p = x.nodes
    if not len(p): continue
    q = p[0].location
    if not q.valid() or not (o <= q.x <= l and s <= q.y <= n_): continue
    cam.append((x.id, dict(x.tags), array.array('q', [i.ref for i in p]), array.array('i', [v for i in p for v in ((i.location.x, i.location.y) if i.location.valid() else (0, 0))])))
diz('nós', len(nos), 'caminhos', len(cam))
pickle.dump(nos, open(sys.argv[2] + '/nos.pkl', 'wb'), 5); pickle.dump(cam, open(sys.argv[2] + '/cam.pkl', 'wb'), 5)
tem = {c[0] for c in cam}
falta = membros - tem
del cam
for x in osmium.FileProcessor(sys.argv[1], osmium.osm.NODE | osmium.osm.WAY).with_locations('flex_mem').with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.IdFilter(falta)):
    p = x.nodes; q = p[0].location if len(p) else None
    if q is None or not q.valid() or not (o - 2000000 <= q.x <= l + 2000000 and s - 2000000 <= q.y <= n_ + 2000000): continue
    soltos[x.id] = (dict(x.tags), array.array('q', [i.ref for i in p]), array.array('i', [v for i in p for v in ((i.location.x, i.location.y) if i.location.valid() else (0, 0))]))
diz('membros sem etiqueta', len(soltos))
pickle.dump((rel, soltos), open(sys.argv[2] + '/rel.pkl', 'wb'), 5)
diz('pronto')
