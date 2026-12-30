#!/usr/bin/env bash
# Refaz o mapa do app: ruas, prédios e endereços do OpenStreetMap, e radares da CET, do DER e da ANTT.
#
#   mapa/gerar.sh ~/mapa-do-carro          baixa o que faltar, calcula e troca o mapa que está em public/
#   mapa/gerar.sh ~/mapa-do-carro conferir faz tudo, menos trocar
#
# Baixa uns 900 MB, usa uns 5 GB na pasta de trabalho (pode apagar depois) e leva uns 20 minutos.
# Para pegar dados novos, use uma pasta vazia.
set -euo pipefail
aqui=$(cd "$(dirname "$0")" && pwd)
T=${1:?diga a pasta de trabalho, por exemplo: mapa/gerar.sh ~/mapa-do-carro}
mkdir -p "$T"/{baixados,bruto,blocos,pacotes,dados}
T=$(cd "$T" && pwd)
B=$T/bruto

# -I: o Python não carrega nenhum programa das pastas com dados baixados
passo() {
  echo "== $1 ${3:-}"
  nice -n 5 python3 -I -B -c 'import runpy, sys; sys.path[:0] = sys.argv[1:3]; sys.argv = sys.argv[3:]; runpy.run_path(sys.argv[0], run_name="__main__")' "$T/py" "$aqui" "$aqui/$1.py" "${@:2}"
}
baixar() { [ -s "$2" ] || { curl -fL --retry 3 -o "$2.parte" "$1" && mv "$2.parte" "$2"; }; }

[ -d "$T/py" ] || python3 -m pip install --quiet --target "$T/py" numpy shapely osmium
radares=https://github.com/alexandrehpiva/radar-alert-data/releases/latest/download
baixar "$radares/radars-SP.json" "$T/baixados/radars-SP.json"
baixar "$radares/manifest.json" "$T/baixados/manifest.json"
# o que cada radar da CET multa: o arquivo mais novo da Prefeitura
if [ ! -s "$T/baixados/cet.csv" ]; then
  cet=$(curl -fsSL --retry 3 "https://dados.prefeitura.sp.gov.br/api/3/action/package_show?id=fiscalizacao-eletronica-do-transito" | python3 -I -c 'import json, sys; print(max((r for r in json.load(sys.stdin)["result"]["resources"] if r["url"].endswith(".csv") and "dicionario" not in r["url"]), key=lambda r: r["last_modified"])["url"])')
  baixar "$cet" "$T/baixados/cet.csv"
fi
if [ ! -s "$B/rel.pkl" ]; then
  baixar https://download.geofabrik.de/south-america/brazil/sudeste-latest.osm.pbf "$T/baixados/sudeste.osm.pbf"
  passo 0_numeros "$T/baixados/sudeste.osm.pbf" "$B" numeros
  passo 0_numeros "$T/baixados/sudeste.osm.pbf" "$B" cidades
  passo 0_extrair "$T/baixados/sudeste.osm.pbf" "$B"
fi
data=$(python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1]))["generated_at"][:10])' "$T/baixados/manifest.json")

passo a_preparar "$B"
passo b_relevo "$B"
passo c_pintura "$B"
passo e_grafo "$B" "$T/dados"
passo f_busca "$B" "$T/dados"
passo g_radares "$B" "$T/baixados/radars-SP.json" "$T/dados" "$data"
passo h_tipos "$T/dados/radares.json" "$T/baixados/cet.csv"
find "$T/blocos" "$T/pacotes" -type f -delete # são arquivos demais para o rm
passo c_blocos "$B" "$T/blocos"
passo d_pacotes "$T/blocos" "$T/pacotes"

[ "${2:-}" = conferir ] && { echo "Pronto em $T, sem trocar o mapa do app."; exit; }
publico=$aqui/../public
rm -f "$publico"/mapa/*
cp "$T"/pacotes/* "$publico/mapa/"
cp "$T"/dados/{grafo.bin,busca.bin,radares.json} "$publico/"
echo "Mapa trocado. Confira com: npm test -w carro"
