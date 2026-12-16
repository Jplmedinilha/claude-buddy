# Bonequinho curte música (Spotify): design

## Intenção
Quando o usuário ouve música no Spotify, o bonequinho continua fazendo o que o Claude Code manda, mas de fone de ouvido, dançando e curtindo. É o "mais vida" que tinha ficado para depois.

## Objetivos
- Dar play no Spotify: ele põe o fone (2 quadros, o fone desce até a cabeça) e começa a balançar no ritmo, com notinhas musicais subindo.
- Parado (cadeira): balança na cadeira com a cerveja. Trabalhando: a animação de sempre, com fone e balanço.
- Placa "EI!" e tonto: fone sim, balanço e notinhas não, para o aviso continuar claro.
- Pausar: para de balançar na hora; tira o fone depois de 5 s sem música, para não piscar ao trocar de faixa.
- Item "Reagir à música" na bandeja (ligado por padrão).
- Painel de debug ganha o botão "música"; `dev:mock` liga e desliga a música sozinho.

## Não objetivos
- Ritmo real da música: nem o Windows nem o Spotify o informam. O balanço tem ritmo fixo (120 bpm).
- Outros players (YouTube no navegador etc.).
- Mostrar o nome da música.

## Abordagens
- **(a) Camada por cima das animações (escolhida).** Fone, balanço e notinhas valem para todos os estados; animação nova já dança sozinha.
- (b) Uma versão dançando de cada animação: mais expressiva, mas ~60 quadros novos e o dobro de trabalho em todo sprite futuro.

Detecção (decisão minha): a central de mídia do Windows (a mesma do controle de volume), filtrada pelo app do Spotify. Não precisa de login nem da API web do Spotify. Um processo PowerShell leve consulta a cada 1 s e só escreve quando o estado muda; ele encerra sozinho se o app fechar.

## Decisões de implementação
- A cabeça é achada pela fita do chapéu (6 pixels `H` numa linha, presente em todos os quadros): `Animation.head(frame)`.
- O estado da música (`playing`, `headphones`) é decidido no main (regra dos 5 s) e enviado ao renderer por IPC.
- Movimento reduzido do Windows: fone sim, balanço e notinhas só com "Forçar animações".
