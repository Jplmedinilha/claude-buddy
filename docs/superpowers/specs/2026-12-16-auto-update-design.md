# Download e atualização automática: design

## Intenção
Quem quer usar o Claude Buddy baixa o instalador pronto no GitHub, sem clonar o repositório nem rodar `npm run dist`. Depois de instalado, o widget procura versões novas sozinho, baixa em segundo plano e se atualiza ao reiniciar. O README mostra quantas vezes o instalador da versão atual foi baixado.

## Objetivos
- **Releases no GitHub:** cada versão vira um release em `github.com/Jplmedinilha/claude-buddy/releases`, com o instalador, o portátil e os arquivos que o auto-update lê (`latest.yml` e `.blockmap`).
- **Release automático:** uma tag `vX.Y.Z` enviada ao GitHub dispara um workflow do GitHub Actions. Ele roda os testes, gera os executáveis e cria o release como **rascunho**. A versão só chega aos usuários quando o rascunho é publicado à mão.
- **Link fixo para baixar:** o instalador tem o mesmo nome em todas as versões (`Claude-Buddy-setup.exe`). Assim, `releases/latest/download/Claude-Buddy-setup.exe` sempre baixa a última versão.
- **Atualização automática (versão instalada):**
  - Procura versão nova 30 s depois de abrir e depois a cada 6 h.
  - Baixa em segundo plano, só a diferença quando der (`.blockmap`).
  - Com o download pronto, a bandeja oferece "Reiniciar e instalar a versão X.Y.Z". Se o usuário não clicar, a versão instala sozinha quando o app fechar.
  - Depois de instalar, o app reabre sozinho.
- **Nunca pede administrador:** o instalador põe o app sempre na pasta do usuário (`%LOCALAPPDATA%\Programs\claude-buddy`), sem perguntar a pasta nem "para todos os usuários". Instalar e atualizar nunca abre o pedido de permissão do Windows.
- **Modo manual (portátil, ou app numa pasta sem permissão de escrita):** não se atualiza sozinho. Procura versão nova do mesmo jeito, mas só avisa na bandeja ("Baixar a versão X.Y.Z"). O item abre a página do release no navegador.
- **Preferência na bandeja:** "Procurar novas versões", ligada por padrão. Desligada, o app não consulta o GitHub sozinho.
- **Procurar agora:** um item na bandeja procura na hora, mesmo com a preferência desligada, e responde com uma caixa de diálogo ("Você já está na versão mais nova", "Baixando a versão X.Y.Z…" ou o erro).
- **Versão atual visível:** a bandeja mostra "Claude Buddy X.Y.Z" num item desabilitado, para o usuário saber em que versão está.
- **Contador no README:** um badge do shields.io com os downloads do instalador da última versão.

## Não objetivos
- **Assinatura de código paga.** Os executáveis continuam sem assinatura (veja [Assinatura](#assinatura)).
- **Contar usuários ativos.** O app não manda nenhum sinal para servidor nenhum. O contador é só o que o GitHub já mede.
- **Total de downloads de todas as versões.** O badge mostra só a versão atual e zera a cada release (veja [Abordagens do contador](#abordagens-do-contador)).
- **Canais beta ou prerelease.** Todo usuário recebe só versões publicadas e marcadas como estáveis.
- **Atualizar sem o usuário saber.** A instalação só acontece quando ele clica no item ou quando fecha o app.
- **Voltar para uma versão anterior pelo app.** Quem quiser baixa a antiga na página de releases.

## Abordagens
- **(a) GitHub Releases + `electron-updater` (escolhida).** É o par padrão do electron-builder, que o projeto já usa. O repositório é público, então o updater lê os releases sem token. O GitHub hospeda tudo de graça.
- (b) Hospedagem própria (provider `generic`). Daria para hospedar em qualquer servidor estático, mas exige manter um servidor e não ganha nada sobre (a) num repo público.
- (c) Só avisar que há versão nova e mandar baixar à mão. É mais simples, mas o usuário fica preso em versões velhas. Vira o comportamento só do portátil.

## Abordagens do contador
- (A) `downloads/total` do repositório. Soma também o `latest.yml`, que cada app instalado baixa a cada consulta, então o número mede consultas e não downloads.
- **(B) Só o instalador da última versão (escolhida).** `downloads/Jplmedinilha/claude-buddy/latest/Claude-Buddy-setup.exe`. Não exige nada além do nome fixo do arquivo. O número volta a zero a cada versão e inclui quem chegou pelo auto-update: na prática, mostra quantas instalações estão na versão atual.
- (C) Um workflow diário que soma os `.exe` de todos os releases num JSON e um badge `endpoint`. Daria um total que só cresce, mas é uma peça a mais para manter.

## Decisões de implementação

### Build e release
- **Nomes sem versão** em `electron-builder.yml`:
  - `nsis.artifactName: Claude-Buddy-setup.${ext}` (no bloco do instalador, logo abaixo)
  - `portable.artifactName: Claude-Buddy-portable.${ext}`
  - O `latest.yml` aponta para o arquivo pelo nome e o download passa pela tag do release, então o nome fixo não atrapalha o updater.
- **Instalador de um clique, só para o usuário** em `electron-builder.yml`:
  ```yaml
  nsis:
    artifactName: Claude-Buddy-setup.${ext}
    oneClick: true        # sem páginas: instala e abre
    perMachine: false     # sempre em %LOCALAPPDATA%\Programs, sem administrador
    shortcutName: Claude Buddy
  ```
  - Sai o `allowToChangeInstallationDirectory: true`. Com ele, o usuário podia escolher `C:\Program Files`, e cada atualização pediria administrador.
  - Sai também o `oneClick: false`. O instalador assistido com `perMachine: false` mostra a página "Só para mim / Para todos os usuários", e "Para todos" instala em `Program Files`, com o mesmo problema. Conferir no primeiro build que essa página e a de pasta sumiram.
  - O desinstalador continua em "Adicionar ou remover programas", e o atalho continua no menu Iniciar.
- **`publish` em `electron-builder.yml`:** `provider: github`, `owner: Jplmedinilha`, `repo: claude-buddy`, `releaseType: draft`. Com isso o electron-builder também grava o `app-update.yml` dentro do app instalado.
- **`electron-updater` vai em `devDependencies`, não em `dependencies`.** O `electron-builder.yml` não empacota `node_modules` (`files: out/**`), e o electron-vite deixa de fora do bundle o que está em `dependencies`. Se o pacote fosse para `dependencies`, o app instalado quebraria ao abrir com "Cannot find module". Em `devDependencies`, o Vite o embute em `out/main`. Conferir no primeiro build que o bundle carrega sem erro.
- **Workflow `.github/workflows/release.yml`:**
  ```yaml
  on:
    push:
      tags: ['v*']
  permissions:
    contents: write          # para criar o release
  jobs:
    release:
      runs-on: windows-latest
      steps:
        - uses: actions/checkout@v4
        - uses: actions/setup-node@v4
          with: { node-version: 22, cache: npm }
        - run: npm ci
        - name: A tag bate com o package.json
          shell: bash
          run: test "${GITHUB_REF_NAME}" = "v$(node -p "require('./package.json').version")"
        - run: npm run typecheck
        - run: npm test
        - run: npx electron-vite build && npx electron-builder --win --publish always
          env:
            GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
  ```
  - O passo da tag evita publicar `v0.2.0` com o `package.json` ainda em `0.1.0`: o updater compararia versões erradas.
  - O runner usa `D:\a\…` com a letra maiúscula, então o problema do Vitest com `d:` minúsculo não aparece.
- **Como lançar uma versão:**
  1. Sobe o `version` no `package.json` e faz commit.
  2. `git tag vX.Y.Z` e `git push --tags`.
  3. Espera o workflow e confere o rascunho em Releases. Dá para baixar o instalador do rascunho e testar.
  4. Publica o rascunho. A partir daí, os apps instalados encontram a versão.

### Updater no main
- **Arquivo novo `src/main/updater.ts`.** Cria e controla o `autoUpdater`, com o I/O injetado como no resto do projeto (`createUpdater({ updater, mode, openExternal, … })`), para testar sem rede.
- **Regras puras em `src/shared/update.ts`:** o estado da atualização (`idle`, `checking`, `available`, `downloading`, `ready`, `error`) e o que a bandeja mostra em cada estado, no modo `auto` e no `manual`. Teste ao lado (`update.test.ts`).
- **Só no app empacotado** (`app.isPackaged`). Em `npm run dev` o updater não existe, e a bandeja mostra só a versão.
- **Modo, decidido uma vez ao abrir** (`updateMode` em `main/updater.ts`):
  - `manual` no portátil, detectado por `process.env.PORTABLE_EXECUTABLE_FILE`, como o `loginItem` já faz em `tray.ts`.
  - `manual` se o app não consegue escrever na própria pasta (`dirname(process.execPath)`). É o caso de uma instalação antiga em `C:\Program Files`. O teste cria e apaga um arquivo vazio ali: no Windows, `fs.access` com `W_OK` olha só o atributo "somente leitura" e ignora as permissões da pasta, então não serve.
  - `auto` no resto, que com o instalador novo é sempre `%LOCALAPPDATA%\Programs`.
- **Modo `manual`:** `autoDownload = false`, e o evento `update-available` só guarda a versão para a bandeja. Sem isso, no portátil o updater baixaria e rodaria o instalador, criando uma segunda cópia instalada; na pasta protegida, pediria administrador.
- **Modo `auto`:** `autoDownload = true` e `autoInstallOnAppQuit = true`. O item da bandeja chama `quitAndInstall(true, true)`: instala sem mostrar o instalador e reabre o app. Como a pasta é do usuário, o Windows não pede permissão.
- **Timers:** a primeira consulta fica 30 s depois da abertura, para não competir com a primeira consulta de uso. Depois, a cada 6 h. Desligar a preferência para o timer; religar consulta na hora e reinicia o timer.
- **Logs:** `autoUpdater.logger` recebe um objeto que só repassa `warn` e `error` com o prefixo `[updater]`. O logger padrão escreveria tudo no console.
- **Falhas:** sem internet, GitHub fora do ar, `latest.yml` faltando ou corrompido viram estado `error` e um `console.warn`. A próxima consulta tenta de novo. Nunca crash, nunca caixa de diálogo sem o usuário ter pedido. Só o "Procurar agora" mostra o erro.
- **Hooks:** nada muda. O `settings.json` de cada conta aponta para `%APPDATA%\claude-buddy\buddy-hook.js`, um caminho que não muda entre versões, e o `refreshHookCopy` (`main/index.ts`) já atualiza essa cópia ao abrir a versão nova.

### Bandeja
- **Nomes que não se confundem com "Atualizar agora"**, que hoje consulta o uso do plano. Os itens novos falam de "versão", nunca de "atualizar":
  - "Claude Buddy X.Y.Z" (desabilitado, só informa).
  - "Procurar novas versões" (checkbox, a preferência).
  - "Procurar versão nova agora".
  - Quando houver: "Reiniciar e instalar a versão X.Y.Z" (modo `auto`) ou "Baixar a versão X.Y.Z" (modo `manual`).
  - Na pasta protegida, o "Baixar a versão X.Y.Z" abre uma caixa de diálogo antes do navegador: "Esta cópia está numa pasta que pede administrador para atualizar. Desinstale-a e instale a versão nova, que fica na sua pasta de usuário e se atualiza sozinha."
- Ficam num grupo perto do fim, antes de "Sair", separados por `separator`.
- **Preferência:** `checkUpdates: boolean` em `Settings`, com `true` em `DEFAULTS` (`main/settings.ts`). O renderer não precisa dela, então não entra em `WidgetPrefs` nem em `sendPrefs`.

### Modo mock
- Com `BUDDY_MOCK=1`, o updater é trocado por um falso que passa por `checking` → `downloading` → `ready`. Assim dá para ver os itens da bandeja em `npm run dev:mock` sem publicar nada.

### README
- **Badge no topo:**
  ```markdown
  [![Downloads da versão atual](https://img.shields.io/github/downloads/Jplmedinilha/claude-buddy/latest/Claude-Buddy-setup.exe)](https://github.com/Jplmedinilha/claude-buddy/releases/latest)
  ```
  - O shields usa o último release publicado. Rascunhos não entram.
- **"Instalar" muda:** o caminho principal passa a ser baixar o `Claude-Buddy-setup.exe` em Releases. O `npm run dist` vai para a seção Desenvolvimento.
- **Seção nova "Atualizações":** como o app procura versões, o que acontece no portátil e numa pasta protegida, e como desligar.
- **"Instalar" diz onde o app fica:** `%LOCALAPPDATA%\Programs\claude-buddy`, sem escolher a pasta e sem pedir administrador.
- **Tabela "Bandeja":** os itens novos.
- **Desenvolvimento:** o passo a passo para lançar uma versão.

### CLAUDE.md
- **Restrições:** o updater só fala com `github.com` e `objects.githubusercontent.com`, não manda token nem dado nenhum e não consulta nada com a preferência desligada.
- **Comandos:** como lançar uma versão (tag + publicar o rascunho).

## Assinatura
- Os executáveis continuam sem assinatura. O SmartScreen avisa no primeiro download pelo navegador, como já diz o README.
- As atualizações baixadas pelo app não recebem a marca de "baixado da internet", então não mostram o aviso.
- Se um dia o aviso incomodar, a opção gratuita é a SignPath Foundation, que assina projetos open source. Ela pede uma licença aprovada pela OSI (o repositório ainda não tem `LICENSE`) e uma aprovação do projeto. A assinatura entraria como um passo do workflow, sem mudar o resto.

## Riscos e pendências
- **Instalações antigas:** quem já tem a 0.1.0 instalada pelo `npm run dist` não tem o updater e precisa baixar a primeira versão com auto-update à mão. Depois disso, as próximas chegam sozinhas.
- **0.1.0 na pasta do usuário:** o NSIS identifica o app pelo `appId`, não pelo nome do arquivo, então o instalador novo instala por cima sem duplicar. Conferir no primeiro teste.
- **0.1.0 em `Program Files`:** o instalador novo, só para o usuário, não consegue remover a cópia de lá e pode deixar duas instaladas. A cópia antiga não tem updater, então o caminho é desinstalar à mão antes. O README avisa. Conferir no primeiro teste o que o instalador faz nesse caso.
- **Instalação controlada pela TI:** sem "para todos os usuários", quem quiser instalar numa máquina compartilhada instala em cada usuário. Para um widget pessoal, é aceitável.

## Testes
- **Unitários:**
  - `shared/update.test.ts` cobre a máquina de estados e os itens da bandeja (modo `auto` e `manual`, preferência ligada e desligada, erro).
  - `main/updater.test.ts` cobre os timers e a preferência com um `autoUpdater` falso e tempo injetado. Cobre também o `updateMode`: portátil, pasta com escrita e pasta sem escrita, com o `fs` injetado.
- **Ponta a ponta, uma vez:**
  1. Publica a `v0.2.0` e instala pelo `Claude-Buddy-setup.exe` do release. Confere que o instalador não pergunta nada, não pede administrador e põe o app em `%LOCALAPPDATA%\Programs\claude-buddy`.
  2. Publica a `v0.2.1`.
  3. Usa "Procurar versão nova agora" na 0.2.0 instalada, espera o download e clica em "Reiniciar e instalar". O Windows não pode pedir administrador.
  4. Confere que o app reabre na 0.2.1, com as configurações e a integração intactas.
  5. Repete com o portátil e confere que ele só avisa e abre a página do release.
  6. Confere o badge no README.
