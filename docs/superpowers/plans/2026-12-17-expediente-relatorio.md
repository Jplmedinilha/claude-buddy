# Expediente, vida dos bonecos e correção da troca de conta (0.5.0): relatório

Relatório da implementação, escrito ao fim dela (2026-12-17). Depois disso, o PR foi mesclado e o release publicado à mão,
os dois em 2026-12-17.

**Spec:** `docs/superpowers/specs/2026-12-16-expediente-design.md`

## Links
- PR: https://github.com/Jplmedinilha/claude-buddy/pull/5 (mesclado)
- Release v0.5.0: https://github.com/Jplmedinilha/claude-buddy/releases/tag/v0.5.0 (criado como rascunho, com instalador, portátil, blockmap e latest.yml; texto EN + `---` + PT; publicado depois)
- Workflow: https://github.com/Jplmedinilha/claude-buddy/actions/runs/49966081571 (sucesso na 1ª tentativa)

## Feito
- **Correção da troca de conta:** o endpoint de uso responde 429 (`retry-after` de 300 s) depois de 3 consultas rápidas. Cada troca criava um poller que consultava na hora, sem dados guardados → "Sem conexão". Agora `PollMemory` por conta (último snapshot mostrado na hora, próxima consulta no horário combinado, pausa do 429 respeitada também pelo "Atualizar agora") e o status novo `limited` ("Muitas consultas").
- **Preferências:** `workday` e `life` (validação, tela, IPC), `lastSeenVersion`, ações `previewShow` e `openReleases`, canal `buddy:show` e `buddy:news`.
- **Expediente:** `shared/workday.ts` (fases, marcos, hora extra, textos), barra com sol/lua em `WorkdayBar`, card 16 px mais alto (`cardFor(compact, workday)`), linha de 2 px na faixa.
- **Fogos:** `fireworks.ts` (simulação pura, teto por show, sexta 1,5×) e `Fireworks.tsx` (rAF só durante o show). Agendamento com `setTimeout` exato para o próximo marco, rearmado após show, mudança de preferência e `visibilitychange`.
- **Comemoração, alongamento e brinde** no `Stage` e no `StripStage`, com testes (tabela de quem comemora, cancelamento de cenas, brinde/toca-aqui, movimento reduzido, sorteio sem sobreposição com comemorações e alongamentos).
- **Vida dos bonecos:** videogame (`restAnim`), chapéu de sexta, suor/pânico, reset da sessão, cochilo (um `setTimeout` por boneco), alongamento, clique (pulinho + coração, 5 cliques = tonto), olheiras/bocejo/lanterna na hora extra. Camadas em `paint.ts` com `layers.test.ts`.
- **Notas da versão** embutidas na tela (Configurações → Versões), notificação após atualizar (só empacotado, respeita `notify`), teste em disco e passo novo no `release.yml`.
- **Debug e mock:** botões de show, reset, horário/dia/uso forçados, dormir/alongar, novidades; `dev:mock` com relógio a 1 h por minuto e uso subindo até o pânico e resetando.
- README (en + pt) e CLAUDE.md atualizados.

## Decisões para revisar
- **Branch:** o spec pedia `feat/configuracoes`, mas ela já tinha sido mesclada (PR #4). Usei `feat/expediente` a partir da `main`.
- **Bug achado na verificação visual:** com a barra, `cardFor` devolvia um objeto novo a cada render e os bonecos se teletransportavam (sem levantar nem andar). Agora devolve sempre o mesmo objeto, com teste.
- **Teste do hook** (`desiste em ~500 ms`): falhava às vezes com a suíte em paralelo porque media o tempo de abrir o `node`. Agora desconta um `node -e ""` medido na hora. O hook não mudou.
- **Relógio do mock:** `WidgetPrefs.clock` (opcional, só no mock) e o relógio da tela a cada 2 s só no mock; em produção continua 30 s.
- **Comemoração do debug** ignora as preferências e a reunião (é para testar); o marco e o "Ver o show" seguem as regras.
- O modo barra de tarefas vem ligado por padrão: lá não há fogos, só comemoração e a linha da barra.
- Na tela cheia, os fogos aparecem por cima no modo normal (pendência do próprio spec).

## Verificação
- `npm run typecheck`: sem erros (tsconfig.node e tsconfig.web).
- `npm test`: `Test Files 36 passed (36)`, `Tests 1044 passed (1044)`.
- `npm run dist`: `dist/Claude-Buddy-setup.exe` e `dist/Claude-Buddy-portable.exe`.
- Visual: o `dev:mock` não abre com o Claude Buddy instalado rodando (trava de instância única; não fechei o seu app). Conferi as telas num harness do Electron que carrega o renderer do build com um `window.buddy` falso: barra com sol, fogos + comemoração, hora extra laranja com lua, compacto no tema claro e a tela de configurações.

## CPU (harness: janela opaca, 3 bonecos, "Forçar animações", soma de todos os processos do Electron, inclusive GPU)
- Sem as novidades (expediente e vida desligados): ~10% de um núcleo (9,5 a 11,7%).
- Com tudo ligado, parado: ~13% de um núcleo (13,0 a 13,3%). A diferença fica perto do ruído da medição (~2 pontos).
- Durante o finale (60 s de fogos): ~21% de um núcleo.
- É uma medição pessimista (janela opaca, movimento forçado); o widget transparente real deve ficar abaixo. Vale conferir no Gerenciador de Tarefas com o app instalado.

## Pendências
- Testar no app instalado: notificação de "novidades" depois de atualizar da 0.4.0, troca de conta com o widget aberto por alguns minutos, clique nos bonecos com o click-through desligado.
- ~~Publicar o rascunho e mesclar o PR~~: feito em 2026-12-17.
