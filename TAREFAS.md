# Tarefas

O que falta no Carro 3D. Quer ajudar? Escolha um item e abra uma [issue](https://github.com/twichhs/carro-3d/issues) ou um pull request.

## Prioridade

- [ ] **Travamento ao pesquisar um destino.** Acontece num Galaxy A16. Falta descobrir a causa. A busca está em `carro/src/rota/busca.ts`.

## Testes

Na rua, peça para um passageiro anotar. Nunca mexa no app dirigindo.

- [ ] Viagem com paradas no celular e no Android Auto
- [ ] "Estacionei aqui": guardar a vaga e achar o carro depois
- [ ] Busca com nomes de lugares e endereços do dia a dia
- [ ] Uso junto com o Spotify no Android Auto, que já causou travamentos pontuais
- [ ] Outros celulares e outros carros. Conte o modelo, a versão do Android e se o passo "Reinstalar" funcionou
- [ ] Teste automático do tempo de resposta da busca

## Endereços e lugares

- [ ] Incluir comércios e serviços que faltam no mapa. Hoje só 6 lugares foram acrescentados à mão, em `carro/public/complemento.json`
- [ ] Melhorar a numeração das casas. Sem referência por perto, o app mostra o número como "aproximado"
- [ ] Juntar mais sinônimos e abreviações na busca
- [ ] Atualizar o mapa com dados novos do OpenStreetMap

Para sugerir um lugar, mande nome, endereço e uma fonte pública. O melhor caminho é cadastrar direto no [OpenStreetMap](https://www.openstreetmap.org): assim todo mundo aproveita. Não copie dados do Google Maps nem do Waze, porque a licença deles não permite.

## Radares

A lista tem 1.819 radares, com dados de 11/12/2026.

- [ ] Atualizar a lista com as fontes oficiais
- [ ] Conferir os 767 que vieram só do OpenStreetMap
- [ ] Confirmar o sentido dos 265 que hoje avisam nos dois sentidos
- [ ] Completar o limite de velocidade de 52 radares e lombadas eletrônicas que estão sem ele
- [ ] Buscar fontes abertas das outras cidades da Grande São Paulo

Para avisar de um erro, mande a rua, o sentido, o limite da placa e a data em que você viu.

## Cuidado com a privacidade

Antes de mandar foto, vídeo ou captura de tela, esconda sua casa, seu trabalho e o histórico de destinos.
