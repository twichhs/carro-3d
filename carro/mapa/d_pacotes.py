# etapa D: junta os blocos de 500 m em pacotes de 2 km (4 x 4), para o app abrir poucos arquivos
import sys, os, collections, struct, json
B, S = sys.argv[1], sys.argv[2]; os.makedirs(S, exist_ok=True); por = collections.defaultdict(dict); LADO = 4
for f in os.listdir(B):
    i, j = map(int, f[:-4].split('_')); por[(i // LADO, j // LADO)][(j % LADO) * LADO + i % LADO] = f
tot = 0; mai = 0
for (I, J), d in por.items():
    dados = [open(os.path.join(B, d[k]), 'rb').read() if k in d else b'' for k in range(LADO * LADO)]; ini = [0]
    for x in dados: ini.append(ini[-1] + len(x))
    b = struct.pack('<%dI' % len(ini), *ini) + b''.join(dados); open(f'{S}/{I}_{J}.bin', 'wb').write(b); tot += len(b); mai = max(mai, len(b))
I = [k[0] for k in por]; J = [k[1] for k in por]; x0, x1, y0, y1 = min(I), max(I), min(J), max(J)
linhas = [''.join('1' if (i, j) in por else '0' for i in range(x0, x1 + 1)) for j in range(y0, y1 + 1)]
json.dump({'bloco': 500, 'lado': LADO, 'x0': x0, 'y0': y0, 'tem': linhas}, open(f'{S}/indice.json', 'w'), separators=(',', ':'))
print(len(por), 'pacotes', round(tot / 1e6, 1), 'MB; maior', round(mai / 1e3), 'kB', (x0, x1, y0, y1))
