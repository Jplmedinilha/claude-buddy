# Modo compacto e esconder bonequinho: design

## Intenção
Duas opções novas na bandeja, combináveis, para quem quer o widget mais discreto.

## Objetivos
- **Esconder boneco:** somem bonequinho, cadeira/guarda-sol e cooler; fica só o card. A leitura do Spotify para (ninguém vai ver).
- **Modo compacto:** saem títulos, horário de reset, porcentagem e "Agora: …". Ficam duas barras finas num card de ~200 × 44 px: em cima a sessão, embaixo a semana. A marquinha de "agora" continua dentro da barra. Passar o mouse sobre a barra mostra o detalhe ("Sessão atual: 63%, reseta às 18:09").
- Avisos no compacto: "Sem login"/"Login expirado"/"Sem conexão" viram uma linha curta no lugar das barras; a nota de dados antigos vira um pontinho laranja com o texto no tooltip.
- O card compacto fica ancorado no mesmo canto inferior esquerdo; o mundo do bonequinho (chão, cadeira, ponto de trabalho, beiradas do pulo) acompanha o tamanho do card.

## Não objetivos
- Encolher a janela transparente (as áreas vazias já deixam os cliques passarem).

## Abordagens
- **Layout em função do card (escolhida):** `cardFor(compact)` e as funções do mundo recebem o card. Uma regra só para os dois tamanhos.
- Constantes separadas por modo: duplica a geometria e os testes.

## Decisões de implementação
- Ponto de trabalho = `card.x + card.w - 130` (no normal continua em `CARD.x + 230`).
- Trocar de modo com o bonequinho andando: ele reaparece direto no lugar do estado atual.
- Preferências `hideBuddy` e `compact` (padrão desligadas) vão ao renderer em `WidgetPrefs`.
