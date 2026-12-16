# Vários bonecos, um por sessão: design

## Intenção
Com 2 ou 3 sessões do Claude Code abertas, a tela mostra a mesma quantidade de bonequinhos. Cada um faz o que a sua sessão manda. De tempos em tempos, eles trocam de lugar e fazem coisas juntos, sem nunca ficar um em cima do outro.

## Objetivos
- Um boneco por sessão, até 3. Com mais sessões, aparecem as 3 com eventos mais recentes.
- Cada boneco tem uma cor levemente diferente, ainda laranja, e mantém a cor enquanto a sessão existir.
- O boneco aparece quando a sessão abre (`SessionStart`) ou no primeiro evento. Some quando ela fecha (`SessionEnd`) ou depois de 30 min sem eventos. Depois de 3 min sem eventos, ele vai descansar.
- Quem chega depois de o app abrir entra andando pela direita. Quem sai vai andando até fora da janela.
- Cenas a dois:
  - ajudar no notebook de quem digita;
  - segurar a bancada de quem martela;
  - dar tapinhas em quem ficou tonto;
  - brinde entre dois parados;
  - toca-aqui quando um termina, às vezes.
- Troca de lugar de tempos em tempos.
- Um em cima do outro, nunca. Andando, um pode passar na frente do outro.

## Não objetivos
- Mostrar qual sessão é qual (nome do projeto, pasta). O hook não manda isso, e continua sem mandar.
- Mais de 3 bonecos: não cabe na janela.

## Abordagens
- **(a) Main decide quem, renderer decide onde (escolhida).**
  - O main manda a lista `{ slot, state }[]` pelo canal `buddy:crew`.
  - Um "palco" puro no renderer (`stage.ts`) distribui os lugares e escolhe as cenas.
  - As cenas são só visuais e dependem do tamanho do card e da escala de pixels, que o renderer conhece.
- (b) O main decide tudo, inclusive posições e cenas: mistura geometria de tela com estado de sessão e obriga a mandar o card e a escala para o main.

## Decisões de implementação
- **Slots:** a sessão nova pega o menor slot livre. Sem nenhuma sessão, a próxima herda o boneco que está na tela, para não trocar de cor. Lotado, a sessão com o evento mais antigo cede o slot e volta quando outra fecha.
- **Cor:** só `o` e `O` (o corpo) mudam por boneco (`TINTS`). O cache de quadros é por cor.
- **Layout:**
  - O canto esquerdo da borda de cima do card fica livre para a webcam da reunião, por isso o descanso fica todo à direita.
  - A segunda cadeira fica do outro lado do cooler, espelhada, e os dois dividem o mesmo cooler.
  - O terceiro senta na beirada do card (`perched`, com `baseY` no assento e as pernas penduradas).
  - A janela cresce de 560 para 600 px de largura para a segunda cadeira caber.
- **Pontos de trabalho:** a 84 px um do outro, a partir da direita do card. No compacto cabem dois em cima do card, e o terceiro trabalha no chão, depois das cadeiras.
- **Ocupação:** cada animação sabe as colunas que ocupa (`bounds`, calculado das matrizes). Um ponto de trabalho reserva a união de todos os trabalhos, para trocar de ferramenta sem esbarrar no vizinho.
- **Cenas:**
  - Olham para a direita, e o boneco da direita é espelhado (CSS `scaleX(-1)`).
  - Brinde e toca-aqui usam o relógio comum para os dois baterem juntos.
  - A cena conta o tempo depois que os dois chegam. Se alguém não chegar, ela acaba em 25 s.
  - Se a sessão de um dos dois mudar, a cena acaba na hora.
- **Ritmo:** a primeira cena vem entre 10 e 20 s depois de abrir. As seguintes vêm a cada 20 a 45 s, e as trocas de lugar a cada 35 a 70 s. Tapinha entra na hora, e o toca-aqui tem 50% de chance quando alguém termina.
- **Movimento reduzido** sem "Forçar animações": sem cenas nem trocas de lugar.
