# segunda leitura do mapa: números das casas e limites das cidades
# uso: 0_numeros.py <sudeste.osm.pbf> <pasta de saída> numeros|cidades
import sys, time, pickle, osmium
E7 = 10_000_000; o, s, l, n = (int(v * E7) for v in (-47.21, -24.07, -45.69, -23.18)); t0 = time.time(); diz = lambda *a: print(round(time.time() - t0), 's', *a, flush=True)
if sys.argv[3] == 'numeros':
    N = []
    for x in osmium.FileProcessor(sys.argv[1], osmium.osm.NODE).with_filter(osmium.filter.KeyFilter('addr:housenumber')):
        a, b = x.location.x, x.location.y
        if o <= a <= l and s <= b <= n: N.append((x.tags.get('addr:street'), x.tags['addr:housenumber'], a, b))
    diz('números', len(N)); pickle.dump(N, open(sys.argv[2] + '/numeros.pkl', 'wb'), 5)
else:
    C = []; wkb = osmium.geom.WKBFactory()
    for x in osmium.FileProcessor(sys.argv[1]).with_areas(osmium.filter.TagFilter(('admin_level', '8'))).with_filter(osmium.filter.EntityFilter(osmium.osm.AREA)).with_filter(osmium.filter.TagFilter(('admin_level', '8'))):
        try: C.append((x.tags.get('name'), bytes.fromhex(wkb.create_multipolygon(x))))
        except Exception as e: print('pulou', x.tags.get('name'), e)
    diz('cidades', len(C)); pickle.dump(C, open(sys.argv[2] + '/cidades.pkl', 'wb'), 5)
