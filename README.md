# Carro 3D

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-20232A?logo=react)
![three.js](https://img.shields.io/badge/three.js-0.188-000000?logo=threedotjs)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Capacitor](https://img.shields.io/badge/Capacitor-8-119EFF?logo=capacitor&logoColor=white)
![Java](https://img.shields.io/badge/Java-21-E76F00)
![Android Auto](https://img.shields.io/badge/Android_Auto-Car_App_Library_1.8-3DDC84?logo=androidauto&logoColor=white)
![Python](https://img.shields.io/badge/Python-3-3776AB?logo=python&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-4-6E9F18?logo=vitest&logoColor=white)

| Parte | Stack |
|---|---|
| Mapa 3D | three.js com shaders próprios (GLSL) e Web Workers |
| Interface | React, TypeScript, Tailwind CSS e Vite |
| App Android | Capacitor (Android 8 ou mais novo) |
| Tela do carro | Java e Android for Cars App Library |
| Rotas e busca | TypeScript, direto no aparelho, sem servidor |
| Dados do mapa | Python (osmium, shapely, numpy) sobre o OpenStreetMap |
| Testes | Vitest |

Navegação 3D para a Grande São Paulo, no celular e na tela do carro pelo Android Auto. Mapa, rotas, busca e radares ficam no aparelho: **funciona sem internet**.

[![Demonstração do Carro 3D](docs/demo.gif)](https://cdn.jsdelivr.net/gh/twichhs/carro-3d@main/docs/demo.mp4)

▶️ [Ver o vídeo completo (50 segundos)](https://cdn.jsdelivr.net/gh/twichhs/carro-3d@main/docs/demo.mp4)

### Teste real no carro

[![Carro 3D rodando na tela de um carro pelo Android Auto](docs/teste-no-carro.gif)](https://cdn.jsdelivr.net/gh/twichhs/carro-3d@main/docs/teste-no-carro.mp4)

Rodando pelo Android Auto, na rua, em 30/12/2026. É uma versão de antes da barra de escala. [Ver em qualidade melhor (16 segundos)](https://cdn.jsdelivr.net/gh/twichhs/carro-3d@main/docs/teste-no-carro.mp4)

## O que ele faz

- **Três câmeras:** Padrão, Longa distância e Panorâmica 3D.
- **Escala do mapa:** uma barra de 50% a 200%, para as distâncias na tela parecerem as da rua. Só o mapa muda; a câmera fica onde está.
- **Viagem com paradas:** vários pontos na mesma viagem, cada trecho com a sua cor.
- **Estacionei aqui:** guarda onde o carro ficou e mostra no mapa.
- **Ruas com detalhe:** faixas, setas, placas, semáforos, túneis e viadutos.
- **1.819 radares**, com aviso na tela, na rua e com som. Diz o tipo: velocidade, lombada eletrônica ou avanço de sinal.
- **Duas durações:** com a rua livre e com o trânsito de costume naquele dia e hora.
- **Visual ajustável:** fundo claro ou preto, brilho e nitidez dos prédios e das ruas.
- **Modo leve:** tira os prédios de longe quando o aparelho engasga, sem encurtar a rua.

## Ver no computador

Precisa do [Node.js](https://nodejs.org) 22.12 ou mais novo.

```bash
git clone https://github.com/twichhs/carro-3d.git
cd carro-3d
npm install
npm run carro
```

Abra http://localhost:5182, escolha um destino e toque em **Simular a viagem**. No alto dá para trocar entre a tela do carro e a do celular.

## Instalar no celular

### 1. Preparar as ferramentas (uma vez)

O script do APK foi feito para Linux e procura tudo em `~/Android`:

| Pasta | O que é |
|---|---|
| `~/Android/jdk-21` | [JDK 21](https://adoptium.net/temurin/releases/?version=21) |
| `~/Android/Sdk` | SDK do Android, com as [ferramentas de linha de comando](https://developer.android.com/studio#command-line-tools-only) em `cmdline-tools/latest` |

```bash
export JAVA_HOME=~/Android/jdk-21
~/Android/Sdk/cmdline-tools/latest/bin/sdkmanager "platform-tools" "platforms;android-36" "build-tools;35.0.0"
```

### 2. Criar a sua chave de assinatura (uma vez)

Todo APK precisa ser assinado. Troque `SUA_SENHA`, com pelo menos 6 caracteres:

```bash
mkdir -p ~/chave-dos-apps
~/Android/jdk-21/bin/keytool -genkeypair -keystore ~/chave-dos-apps/chave.jks -alias carro \
  -keyalg RSA -keysize 4096 -validity 10000 -storepass SUA_SENHA -dname "CN=Carro 3D"
printf 'arquivo=chave.jks\nnome=carro\nsenha=SUA_SENHA\n' > ~/chave-dos-apps/chave.properties
chmod 600 ~/chave-dos-apps/*
```

Guarde uma cópia dessa pasta e nunca a ponha no git. Sem ela, não dá para atualizar o app já instalado.

### 3. Gerar e instalar

```bash
npm run carro-apk
```

O APK sai em `apks/carro.apk`. Passe para o celular, toque nele e instale. Se um Samsung barrar, desligue o "Bloqueador automático" em Configurações > Segurança e privacidade.

## Usar no Android Auto

O Android Auto só mostra apps de mapa que o Android registrou como vindos da Play Store. Por isso há um passo a mais:

1. No app, abra **Mais > Usar no carro** e libere a localização com "Permitir o tempo todo".
2. Toque em **Reinstalar** e depois em **Atualizar**. O app se instala por cima dele mesmo com esse registro e fecha. Abra de novo e veja se ficou "Pronto".
3. Nos ajustes do Android Auto, toque 10 vezes em **Versão**. Nos três pontinhos, abra as configurações do desenvolvedor e ligue **Fontes desconhecidas**.
4. Confira se o Carro 3D aparece em "Personalizar acesso rápido".
5. Com o carro parado, conecte o celular e abra o app na tela.

Repita o passo 2 a cada versão nova. Nem todo aparelho aceita esse registro. Se o seu ignorar, ligue o celular pelo cabo, com a depuração USB ligada, e rode `npm run carro-instalar`.

## Desenvolver

| Comando | O que faz |
|---|---|
| `npm run carro` | Prévia no navegador, em http://localhost:5182 |
| `npm run carro-celular` | Prévia no celular, pela mesma rede Wi-Fi (só simulação, sem GPS) |
| `npm run carro-apk` | Gera o APK |
| `npm run carro-instalar` | Instala pelo cabo USB |
| `npm test` | Roda os testes |
| `npm run typecheck -w carro` | Confere os tipos |

```
carro/
  src/mundo/    mapa 3D: câmera, cidade, materiais, placas e o carro
  src/rota/     malha de ruas, cálculo de rota, busca, trânsito e direção
  src/telas/    as telas do app
  src/estado.ts liga tudo: mapa, rota, GPS e interface
  android/      o app Android e a tela do carro, em Java
  mapa/         scripts que geram o mapa e os radares
  modelo/       scripts que desenham o carro
  public/       mapa, ruas, busca e radares já prontos
  testes/       testes automáticos
comum/          visual, botões e peças gerais
```

Bons pontos de partida: as câmeras estão em `JEITOS` e os limites da escala em `ESCALA_MIN` e `ESCALA_MAX` (`src/mundo/camera.ts`), as cores em `src/mundo/cores.ts` e o trânsito em `src/rota/transito.ts`.

**Refazer o mapa com dados novos:** `carro/mapa/gerar.sh ~/mapa-do-carro`. Precisa de Python 3, baixa uns 900 MB e leva cerca de 20 minutos.

## Limites

- Só cobre a Grande São Paulo e arredores, de Jundiaí a Santos e de São Roque a São José dos Campos.
- Não tem trânsito ao vivo: não sabe de acidente, obra ou chuva de agora.
- A lista de radares não é completa, e muitas setas e faixas são deduzidas. **Vale sempre o que está na rua.**
- Está em testes. Já rodou num Android Auto de verdade, mas a viagem com paradas e o "Estacionei aqui" ainda precisam de teste na rua.
- Pode travar ao pesquisar um destino em celulares mais simples. Aconteceu num Galaxy A16.

## Como ajudar

A lista do que falta está em [TAREFAS.md](TAREFAS.md): testes, endereços, radares e o travamento da busca.

## Licença, dados e créditos

- **Código:** licença [MIT](LICENSE). Pode usar, mudar e distribuir, mantendo o aviso de autoria. Ela não vale para os dados abaixo, que seguem as licenças das suas fontes.
- **Ruas, prédios e lugares:** © [colaboradores do OpenStreetMap](https://www.openstreetmap.org/copyright). Os arquivos gerados em `carro/public` (mapa, ruas, busca e radares) são uma base derivada, sob a licença [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- **Radares:** [CET-SP / Prefeitura de São Paulo](https://dados.prefeitura.sp.gov.br/dataset/fiscalizacao-eletronica-do-transito) (CC BY), [DER-SP](https://dadosabertos.sp.gov.br/dataset/radar) (CC BY 4.0), [ANTT](https://dados.antt.gov.br/dataset/radar) (CC BY) e OpenStreetMap (ODbL), reunidos por [radar-alert-data](https://github.com/alexandrehpiva/radar-alert-data).
- **Trânsito de costume:** médias de 2025 do [TomTom Traffic Index](https://www.tomtom.com/traffic-index/city/sao-paulo).

O carro foi desenhado para este projeto a partir de medidas e fotos do Honda City. Este projeto não tem ligação com a Honda, o Google, a TomTom nem os órgãos de trânsito.
