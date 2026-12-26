# Vessal — Handoff do Projeto

## Estado atual
- **Todas as 6 etapas de hospedagem no home lab concluídas e validadas** ✅
- **App (Etapas 1–7 iniciais) + Home Lab (Etapas 1–6):** 100% operacionais.
- **Endereço público da API (HTTPS/WSS):** `https://taverna-do-mestre.rove-draco.ts.net:8443`
- **Painel Studio (interno apenas):** `http://192.168.0.111:13001` ou `http://100.74.216.1:13001` (Basic Auth)
- **Postgres:** apenas loopback `127.0.0.1:15432`
- **Taverna do Mestre:** porta `:443` intacta (`307` via relay público).

## Hospedagem no Home Lab (Etapas 1–6 — concluídas)
- [x] `e5c904f` Etapa 1 — Inspeção do home lab (`umbrel`, Debian 13, Docker `28.5.0`, Compose `v5.6.1`, `4.3 GiB` RAM / `384 GB` disco livres).
- [x] `6e86180` Etapa 2 — Supabase self-hosted em `/home/umbrel/vessal-supabase` (10/10 containers `Up`/`healthy`, `unless-stopped`, segredos gerados localmente `chmod 600`, `3.0 GiB` RAM livre após restart).
- [x] `c07ae50` Etapa 3 — Tailscale Funnel `:8443` só API (relay público `209.177.145.97`: `/auth/v1/health`=200, `/`=404, `/pg`=404, portas `13001`/`15432`/`5432` fechadas).
- [x] `c07ae50` Etapa 4 — E-mail/senha bloqueados no servidor (`signup`=400, `password`=422); Google pronto por configuração (aguarda Gabriel colar chaves do Google Cloud no `.env` do home lab).
- [x] `cc53ef1` Etapa 5 — Backup diário `03:30 UTC` (`vessal-backup`, retenção 14 dias, `backup.log`) + restauração real provada em container descartável (`campaigns=1`, `characters=2`, `notes=2`, `scenes=1`, `scene_elements=2`, `assets=1` + arquivo PNG real do Storage).
- [x] Etapa 6 — App apontando para casa (zero `adb reverse`), `verify-homelab-realtime.mjs` provou WSS sync + RLS em tempo real, fix offline em `AuthContext.tsx` (abertura sem travar na splash), cache offline de leitura provado com Wi-Fi desligado no Galaxy M12 (`homelab-offline-cache.png`).

## Medidas do APK (comparação)
- **Anterior (local):** `42.94 MB` (`45,022,913 bytes`), cold start média `522 ms` (`526`, `519`, `521 ms`).
- **Home lab + cache offline:** `42.94 MB` (`45,024,365 bytes`, `+1.4 KB`), cold start: online `518–521 ms` (primeira pós-install `670 ms`, offline `466–469 ms`; média das 3 execuções iniciais `570 ms`, regime estável `~520 ms`).
- **Atual (ícone definitivo):** `42.76 MB` (`44,836,305 bytes`).

## Ícone definitivo do Vessal
- Substituído o ícone padrão do Expo pelos 6 arquivos de `vessal-icon` em `assets/` (`icon.png`, `android-icon-foreground.png`, `android-icon-background.png`, `android-icon-monochrome.png`, `splash-icon.png` em `1024x1024`; `favicon.png` em `196x196`).
- Ajustado `expo.android.adaptiveIcon.backgroundColor` em `app.json` de `#121518` para `#0A0B12` (cor real de `android-icon-background.png`).
- `android-icon-foreground.png` e `android-icon-monochrome.png` redimensionados para **78%** centralizados em `1024x1024` (`maxR = 308,91 px < 312,89 px` da zona segura de `66dp`), pois as pontas superiores do `V` ficavam a `394,18 px` e seriam cortadas na máscara circular do Android.
- `android/app/src/main/res/values/colors.xml` (`splashscreen_background`: `#0A0B12`) e os 5 `drawable-*/splashscreen_logo.png` atualizados localmente para o novo logo dourado.
- Keystore local (`vessal-local.keystore`) recriada fora de `android/` em `~/.android/vessal-local.keystore` (pois `npx expo prebuild --platform android --no-install` limpou `android/` no Expo SDK 58), evitando perda futura em prebuilds.
- Reinstalado no Galaxy M12 (com autorização do Gabriel para desinstalar a assinatura antiga) e validado visualmente na gaveta de aplicativos (Lawnchair, máscara circular) sem cortes (`docs/screenshots/icone-gaveta.png`).

## VTT Profissional + Telão Web (7/7 blocos concluídos ✅)
- [x] `b236efc` **Bloco 1 — Modelo de dados e RLS:** migration `20260101000003_vtt_scene_model.sql` aplicada no Postgres do home lab (`scenes` com grade quadrada/hex, offset, opacidade, escuridão, névoa e colisão; `scene_elements` com `asset_id` e `type='light'`; `scene_walls` 100% GM-only + espelho sanitizado `scene_walls_player` mascarando portas secretas por trigger; `scene_fog_explored`; `campaigns.display_code` + `table_displays` + `table_display_media` + RPCs seguras). Provado 10/10 na API HTTPS real (`scripts/verify-vtt-bloco1.mjs`).
- [x] `1e59eb7` **Bloco 2 — Editor do mestre:** `WallInspectorModal`, `SceneSettingsModal`, `TokenLightInspectorModal`, editor ponto a ponto de paredes/portas/janelas/portas secretas/terreno no `TabletopCanvas` (snap na grade + snap magnético de vértice, fechar sala, desfazer), barra flutuante de toque rápido em portas durante o jogo (abrir/fechar/trancar/revelar), grade quadrada e hexagonal com offset/opacidade, tokens com imagem/rotação/tamanho/barra de vida/visão/luz e fontes de luz soltas.
- [x] `2218160` **Bloco 3 — Motor de visibilidade:** `src/engine/visibility.ts` (raycasting clássico puro, fechamento de frestas `< 0.75px`, interseções em T, proteção para token encostado em parede, `VisibilityCache` LRU) e `src/engine/movement.ts` (colisão com deslizamento tangencial + snap quadrado/hex). 8/8 testes passaram em `scripts/test-visibility.mjs`.
- [x] `cdc9147` **Bloco 4 — Luz, escuridão e névoa em 3 estados:** `src/engine/sceneLighting.ts` + composição Skia no `TabletopCanvas` (`mapa → grade → tokens → luzes/escuridão → névoa → interface`), luz radial suave dentro do polígono visível (tremulação opcional desligada por padrão), visão no escuro, névoa em 3 estados (preto não explorado, memória escurecida, claro visível agora), GM translúcido + controle manual/automático em `scene_fog_explored`.
- [x] `6139f75` **Bloco 5 — Movimento e sincronização Realtime:** colisão de paredes/janelas ao vivo durante o arrasto (visão e luz acompanhando o dedo), snap quadrado/hex com revalidação de colisão ao soltar, broadcast efêmero (`80 ms`), assinaturas incrementais com guarda de versão (`scene_elements`, `scene_walls`, `scene_walls_player`) e reconciliação autoritativa do servidor (`scripts/verify-vtt-bloco5.mjs` 100%).
- [x] `8955a28` **Bloco 6 — Telão Web no GitHub Pages:** modal `DisplaysModal` no app (código curto da mesa, copiar link, aprovar/revogar, toggle seguir câmera) + projeto estático enxuto `web-display/` (**267.9 KB**) reaproveitando `src/engine/visibility.ts` e `src/engine/sceneLighting.ts` + deploy automático via `.github/workflows/deploy-display.yml` em `https://nykaze.github.io/vessal/`.
- [x] **Bloco 7 — Prova final e benchmark no Galaxy M12:** `scripts/verify-vtt-bloco7.mjs` executou estresse (mapa + 30 tokens c/ imagem + 200 paredes + 8 luzes) e sessão completa com 3 clientes (GM no M12 + jogador API/WSS + Telão no GitHub Pages roteado pelo relay público `209.177.145.97:8443`). Capturas: `docs/screenshots/vtt-01-telao-pendente.png` até `vtt-05-memoria-janela-rolagem.png`. Zero erros de console no navegador.

## Medidas finais (VTT completo)
- **APK Release (`arm64-v8a`):** `42.87 MB` (`44,948,157 bytes`)
- **Exportação Web (`web-display/dist/`):** `267.9 KB` (`app.js` 247.4 KB + CSS/HTML/favicon)
- **Abertura a frio no Galaxy M12 (3 execuções):** `530`, `512`, `493 ms` → média **`511.7 ms`**
- **Memória no Galaxy M12 (mapa + 30 tokens c/ imagem + 200 paredes + 8 luzes):** `PSS = 191.5 MB` | `RSS = 261.8 MB`
- **Fluidez no Galaxy M12 (`gfxinfo` durante arrasto na cena cheia):** `122 frames` | `p50 = 13 ms` | `p90 = 15 ms` | `p95 = 16 ms` | `p99 = 17 ms` | janky `36.89%` (`45/122`, acima do orçamento de 16.6 ms por pico de 1–2 ms em aparelho de entrada)
- **Motor de visibilidade (200 segmentos + 8 luzes):** **`10.85 ms` frio** (`1.36 ms/luz`) | **`0.028 ms` quente** (`8/8` hits de cache)

## Limite honesto da névoa no cliente e caminho de correção
- A névoa de guerra desenhada no app/telão protege **a tela**, mas **não** impede um jogador técnico de inspecionar o tráfego de rede e baixar a URL assinada da imagem inteira do mapa enquanto ela for entregue inteira.
- **Caminho de correção (próxima evolução):** pré-fatiar o mapa em tiles `256×256` no upload (ou via função no home lab), registrar cada tile no banco com coordenadas `(tx, ty)`, e emitir URLs assinadas / servir tiles **somente** para células que intersectam polígonos de `scene_fog_explored` ou visão atual dos tokens do jogador.

## Ordem Paranormal + Aba de Itens Genérica (3/3 blocos concluídos ✅)
- [x] `11c1498` **Bloco 1 — Modelo Ordem Paranormal + motor genérico:** extensões genéricas em `src/types/domain.ts`, `src/engine/dice.ts` (`dpool(expr, faces)` e `{expr}dY`), `src/engine/formula.ts` (`appliesTo`, `skill_table` no escopo de fórmulas e `record_list`), `CharacterSheet.tsx` (barra com `max` editável, `multiline`, layouts `grid` e `chips`, tabela de perícias com busca/treinamento/rolagem e cartões editáveis com colunas roláveis). Modelo **Ordem Paranormal** adicionado 100% em `src/data/sampleSystems.json` (zero texto de livro, 28 perícias, 16 condições, defesa/PE por rodada/DT/carga calculados, ficha simplificada para Criatura/NPC). Validado em `scripts/test-ordem-engine.mjs` e `tsc --noEmit` (0 erros).
- [x] `5480f97` **Bloco 2 — Aba de Itens genérica + RLS:** migration `20260101000004_campaign_items.sql` aplicada no home lab (`campaign_items`, `assets.kind` inclui `'item'`, `owns_character`, RLS por papel e RPC `transfer_campaign_item` com trilha de auditoria). UI `ItemsTab`, `ItemEditorModal`, `src/services/items.ts` (busca, filtro por categoria/dono, transferência, 1 toque para virar token respeitando `gm_only`) e aba `Itens` em `CampaignWorkspaceScreen`. Provado 6/6 em `scripts/verify-items-rls.mjs` e `tsc --noEmit` (0 erros).
- [x] `fd18e3d` **Bloco 3 — Inventário na ficha + polish visual + prova no Galaxy M12:** `src/components/items/CharacterInventoryCard.tsx` integrado nas versões celular e tablet de `CharactersTab.tsx` (soma automática de carga/espaços a partir de `inventoryConfig`, barra de progresso, alerta de sobrecarga, chips de limite por categoria, steppers `−`/`+`, transferência auditada, criação de item e 1 toque para virar token). Ajustes cirúrgicos em `CampaignWorkspaceScreen.tsx` (`Anotações` em linha única na barra inferior em telas de 360dp) e `CharacterSheet.tsx` (banner sticky do resultado de rolagem com botão de fechar). APK Release (`arm64-v8a`): `42.93 MB` (`45,013,233 bytes`). Validado ponta a ponta contra o home lab e inspecionado visualmente em 6 capturas (`docs/screenshots/ordem-01..06*.png`).
- [x] **Ficha sem fórmulas cruas + explicação humana ao tocar + pluralização pt-BR:**
  - `src/engine/formulaExplain.ts` (parser AST puro, genérico para qualquer sistema) + `all`/`keepMode` em `src/engine/dice.ts`: removeu 100% de fórmulas cruas, funções (`max`, `min`, `ceil`, `floor`, `if`, `dpool`, `kh`, `kl`) e IDs de variável da ficha e do banner de rolagem (fórmulas continuam intactas e editáveis na aba `Sistema`). Tocar em campo calculado (`Defesa`, `DT de rituais`, `PE por rodada`, `Limite de carga`), máximo de barra calculado, atributo rolável ou perícia abre a explicação em português com os valores atuais substituídos.
  - Grid de atributos compacto com botão curto `Rolar` e número grande e legível entre `−` e `+` em celular estreito (`360dp`) e tablet.
  - `src/utils/pluralize.ts` aplicado em `CharacterInventoryCard.tsx`, `ItemsTab.tsx` e `BoardTab.tsx` (`1 item`, `1 espaço`, `1 parede`).
  - Placeholders técnicos limpos em `src/data/sampleSystems.json` e histórico legível em `DiceDrawer.tsx` / `diceRolls.ts`.
  - Validado: `tsc --noEmit` (0 erros), `scripts/test-ordem-engine.mjs` (3/3), `scripts/test-formula-explain.mjs` (Ordem Paranormal, Vice & Ruas, Última Natal e pluralização). APK Release (`arm64-v8a`): **`42.95 MB` (`45,033,941 bytes`, `+20.7 KB`)**.
  - Capturas inspecionadas no Galaxy M12 (`docs/screenshots/`):
    - `ficha-01-atributos-rolagem.png` — Banner sticky `Agilidade | 7 | 1 dado de 20 → 7` + grid de atributos com botão curto `Rolar` e números grandes.
    - `ficha-02-defesa-explicacao.png` — `Defesa 11` aberta: `10 de base, +1 de Agilidade, +0 de Proteção, +0 de Defesa (outros)` e `DT de rituais 17` sem fórmula.
    - `ficha-03-pericias-rolagem.png` — `Luta | 23 | 2 dados de 20 (9, 18) → maior 18, +5 de treinamento` com ícone `ⓘ` ativo e zero sintaxe técnica.
    - `ficha-04-inventario-singular.png` — `Inventário [1 item]`, `1 / 10 Espaços` e `Lanterna Tática` (`1 × 1 = 1 espaço`).

## Nota de rede (Local Network Access no Chromium)
- Se o PC do Telão estiver conectado à mesma tailnet Tailscale (`MagicDNS`), `taverna-do-mestre.rove-draco.ts.net` resolve para `100.74.216.1` (faixa CGNAT), e navegadores Chromium recentes pedem permissão de *Local Network Access* ao acessar de `https://nykaze.github.io`. Em qualquer rede externa comum (fora da tailnet), o domínio resolve para o IP público do Funnel (`209.177.145.97` / `209.177.145.192`) e funciona direto sem prompt.

## Pendências do Gabriel
1. Google OAuth: chaves já gravadas em `/home/umbrel/vessal-supabase/.env` (`chmod 600`); falta rodar `cd /home/umbrel/vessal-supabase && sudo docker compose up -d auth` no home lab para ativar o serviço.
2. (Opcional) Microsoft Entra com o mesmo callback. Apple continua fora até pagar Apple Developer.
3. Fazer 1 login real com Google no Galaxy M12 em dados móveis (4G/5G) após reiniciar o `auth`.

## Histórico de Releases

| Versão | Build | Data | APK (arm64) | SHA-256 | Notas |
| --- | --- | --- | --- | --- | --- |
| `v1.1.0` | `2` | 2026-12-25 | 43.24 MB | `88afd9441909` | Versionamento, OTA, aviso de APK e feedback |

## Distribuição e Atualização (6/6 blocos concluídos ✅)
- [x] `db5a9bc` **Bloco 1 — Versionamento de verdade:** `scripts/release-android.mjs` (`npm run release:android`), `src/config/appVersion.ts`, elevação para `1.1.0 (build 2)` em todos os arquivos (`package.json`, `app.json`, `build.gradle`, `strings.xml`, `appVersion.ts`), `.gitignore` protegendo `releases/` e `.ota-export/`, guia de backup da keystore no `README.md`.
- [x] `0fef92c` **Bloco 2 — Atualização silenciosa (`expo-updates` self-hosted):** `expo-updates` instalado via `@expo/agent-cli`, migration `20260101000005_ota_updates.sql` aplicada no home lab (`public.app_ota_updates` + RPC `expo_updates_manifest()` com headers Expo Updates v1, `GET` sem `apikey` confirmado com `204`/`200`), `src/services/otaUpdates.ts`, `UpdateNoticeBanner.tsx`, integração em `App.tsx`, `scripts/publish-ota.mjs` (`npm run ota:publish`) e tabela OTA vs APK novo no `README.md`.
- [x] `9ea84a6` **Bloco 3 — Aviso de APK novo (GitHub Releases):** `src/services/apkReleaseCheck.ts` (`compareSemver`, `parseReleaseMandatory`, `checkLatestApkRelease` com timeout 5s e fallback silencioso offline), `ApkUpdateModal.tsx` (botão `Baixar e instalar`, `Lembrar depois` oculto quando obrigatória), integração em `App.tsx` e testes unitários em `scripts/test-release-check.mjs`.
- [x] `f1921d0` **Bloco 4 — Aba de Feedback no app + Storage privado + RLS:** migration `20260101000006_feedback_and_admins.sql` aplicada no home lab (`app_admins` só com Gabriel, `is_app_admin()`, `app_feedback` com Realtime e bucket privado `vessal-feedback`). `src/services/feedback.ts` (coleta automática de versão, modelo e SO), `src/screens/FeedbackScreen.tsx`, rota `Feedback` em `App.tsx` e entrada em `ProfileScreen.tsx`. Provado 6/6 em `scripts/verify-feedback-rls.mjs` (usuário B barrado no texto e na captura, usuário A barrado ao alterar status/resposta, admin lê/baixa/responde).
- [x] `8508f77` **Bloco 5 — Painel do Gabriel em `/admin/` (GitHub Pages):** `web-display/public/admin/index.html`, `admin.css`, `web-display/src/admin.ts` e `web-display/build.mjs` atualizado (telão `/` intacto). Login Google, bloqueio estrito via `is_app_admin()`, filtros por estado/tipo, visualização ampliável de capturas privadas via signed URL, mudança de estado e resposta sincronizada ao app. `GOTRUE_URI_ALLOW_LIST` no home lab atualizado com `https://nykaze.github.io/vessal/**`. Correção de leitura explícita do hash OAuth e tipagem em `caaac5e`.
- [x] **Bloco 6 — Prova final ponta a ponta:** `releases/vessal-v1.1.0-build2.apk` (`43.24 MB` / `45,342,476 bytes`, SHA-256 `88afd9441909`) instalado por cima da `1.0.0` no Galaxy M12 preservando login/dados (`versionCode=2`). OTA real aplicado 2× sem reinstalar (incluindo correção de safe-area em `6e2dd65` / `71842af`!). Release temporária `v1.2.0` criada, verificada no app, dispensada com `Lembrar depois`, abertura offline validada sem erro/trava e release temporária removida. Capturas inspecionadas em `docs/screenshots/`:
  - `dist-01-ota-atualizado.png` — Banner `Vessal atualizado` respeitando a barra de status após OTA ao vivo
  - `dist-02-aviso-apk-novo.png` — Modal `Nova versão disponível` (`v1.1.0 → v1.2.0`) com download direto e `Lembrar depois`
  - `dist-03-feedback-enviado-m12.png` — Feedback com metadados automáticos (`1.1.0 (build 2) · samsung SM-M127F · Android 13`) e captura privada
  - `dist-04-painel-gabriel.png` — Painel `/admin/` logado como Gabriel com captura privada, mudança para `Resolvido` e resposta salva
  - `dist-05-resposta-no-app-m12.png` — Status `Resolvido` e `Resposta do Gabriel` sincronizados de volta no M12
  - `dist-06-painel-outra-conta-barrada.png` — Outra conta (`player@vessal.test`) barrada com `Acesso negado` e zero dados carregados

## Correções do Teste de Estresse (6/6 blocos concluídos + OTA ativa ✅)
- [x] `5726db8` **Bloco 1 — Nada se perde sem aviso:** `src/utils/confirm.ts` (`confirmDestructive` / `confirmUnsavedChanges`), salvamento automático com debounce (1.2s) e indicador discreto em `NotesTab` (pausando em conflito), guarda de alterações não salvas ao trocar aba/sair em `CampaignWorkspaceScreen`/`NotesTab`/`CharacterSheet`/`SystemTab`, confirmação nomeando consequências em todas as ações destrutivas (regenerar código, remover membro, limpar iniciativa, excluir nota/ficha/item/parede/elemento/névoa, remover seção/campo/rolagem e trocar sistema com fichas existentes) e formulário modal prévio para "Criar sistema em branco".
- [x] `bc80b1e` **Bloco 2 — Limites em todos os números:** `src/engine/bounds.ts`, faixas `min`/`max` em `SystemField` e nos 3 modelos de `src/data/sampleSystems.json` (incluindo `NEX 0..100`), validação com aviso visível e steppers travados em `CharacterSheet` (com aviso explícito de valor temporário acima do máximo em barras), `ItemEditorModal` (`0..9999` / `0..1000`), `InitiativeDrawer` (`-50..200`), `dice.ts` (modificador `±1000` e erros amigáveis), `ProfileScreen` (contador `N/40` e limpeza automática do erro) e migration `20260101000007_stress_fixes_bounds_and_account.sql` aplicada no home lab (CHECKs + trigger `validate_character_numeric_bounds` + RPCs de convite/mesa/conta).
- [x] `6c7d5b6` **Bloco 3 — Tela não mente:** `src/lib/campaignEvents.ts` propagando novo código de convite imediatamente entre telas (`useFocusEffect` + emitter), `SystemTab` reutilizando cópias existentes de modelos prontos + exibindo origem/data + selo `Atual` (ocultando ação de usar), ficha PC nascendo sempre com visibilidade `owner` (`Dono + GM`), banner chamativo de modo secreto em `DiceDrawer` com desligamento automático após rolar, `src/engine/tokenSpawn.ts` espalhando novos tokens em espiral de grade a partir do centro (board + itens) e `src/engine/initiative.ts` numerando duplicados `(2)`, limpando valor após adicionar e avisando nome vazio.
- [x] `f2f8d49` **Bloco 4 — Paisagem e navegação:** `CampaignsScreen` com detalhe e modais roláveis + barra compacta em paisagem baixa, `BoardTab` com ferramentas recolhíveis também em tablet/paisagem (botão flutuante `Ferramentas · <cena>` e `sidePanel` rolável), `MembersModal`/`DiceDrawer`/`InitiativeDrawer`/`ModulesSettingsModal` roláveis por inteiro em paisagem, `CharacterSheet` com barra fixa de âncoras de seção preservando rolagem contínua e busca de perícia vazia exibindo aviso com botão `Limpar busca`.
- [x] `9224e2f` **Bloco 5 — Linguagem de jogador:** terminologia unificada para `Mesa`/`Mesas` em todo o app, zero inglês solto (`Add`→`Adicionar`, `PC`→`Jogador`, `Encaixe ON/OFF`→`Encaixe ligado/desligado`), erros de rolagem de dados com exemplo válido (`dice.ts`), sanitização e erros diferenciados ao entrar por código (vazio, formato inválido, `ALREADY_MEMBER`, `INVALID_CODE`), botões `Copiar` e `Enviar` ao lado do código no detalhe da mesa, e rótulos visíveis com dica no toque longo nos ícones do topo da mesa (`Dados`, `Turno`, `Módulos`, `Membros`).
- [x] `bbb6bb7` **Bloco 6 — Saída e conta:** RPCs `update_campaign_details`, `leave_campaign`, `delete_campaign` e `delete_my_account` integrados em `src/services/campaigns.ts` e `src/lib/auth.ts` (`unlinkProvider` + `deleteMyAccount`), ações `Editar mesa`/`Sair da mesa`/`Excluir mesa` com confirmação forte em `MembersModal` e no painel de detalhe de `CampaignsScreen`, `Desvincular` provedor e modal `Excluir conta` exigindo digitar `EXCLUIR` em `ProfileScreen`, estado explícito `Carregando suas mesas...` sem piscar `"Selecione uma mesa"`, e cabeçalho nunca exibindo e-mail antes do nome.
- [x] `628f1fe` **Correção `delete_my_account` + provas no servidor (6/6):** migration `20260101000008_fix_delete_account_rpc.sql` aplicada (evita `DELETE` direto em `storage.objects`; limpeza ocorre via Storage API no cliente antes da RPC). `scripts/test-stress-bounds-and-account.mjs` validou 6/6 contra `https://taverna-do-mestre.rove-draco.ts.net:8443` (5 valores absurdos barrados, ficha válida aceita, `INVALID_FORMAT`/`INVALID_CODE`/`ALREADY_MEMBER`, `update_campaign_details`/`leave_campaign`/`delete_campaign` e `delete_my_account` em usuários descartáveis).
- [x] `6272361` **Polish paisagem (`sideRail`):** barra lateral compacta e rolável em paisagem baixa — todas as 5 abas (`Fichas`, `Itens`, `Quadro`, `Anotações`, `Sistema`) visíveis sem corte em `1600×720`.
- [x] `7642c30` **Publicação OTA silenciosa (`updateId=196c5d3f-3e4f-439a-9f71-368c930805da`):** 100% das correções do app entregues pelo ar para `runtime=1.1.0` (HTTP 200 no GitHub Pages e ativa em `public.app_ota_updates`). Nenhum item ficou aguardando APK novo.
- **Capturas inspecionadas no Galaxy M12 (`docs/screenshots/stress-*.png`, retrato e paisagem, sem reinstalar APK):**
  - `stress-01-ota-e-mesas-retrato.png` — Banner `Vessal atualizado`, título `Mesas`, subtítulo `Mestre Vessal` (sem e-mail)
  - `stress-02-mesas-paisagem.png`, `stress-02b-mesas-paisagem-detalhe.png`, `stress-02c-codigo-copiar.png` — Paisagem real `1600×720` com detalhe rolável, `Copiar`/`Enviar`, `Abrir mesa`, `Editar mesa` e `Excluir mesa` sem cortes
  - `stress-03-entrar-codigo-erro.png` — `Você já é membro desta mesa.`
  - `stress-04-ficha-limites-ancoras.png` — Barra fixa de âncoras (`Identidade` ativa), `NEX (%)` ajustado de `9995%` para `100%` com aviso visível e `+` desabilitado
  - `stress-05-busca-pericia-vazia.png` — `Nenhuma perícia encontrada para "xyz".` + `Limpar busca`
  - `stress-06-quadro-paisagem-recolhido.png` e `stress-06a-quadro-paisagem-aberto.png` — 5 abas visíveis sem corte na barra lateral compacta + botão `<` recolhendo ferramentas
  - `stress-07-sistema-atual-e-modal.png` e `stress-07b-sistema-branco-modal.png` — Selo `Atual`, origem/data (`Criado por você · 25/12/2026`) e modal `Novo sistema em branco`
  - `stress-08-dados-secreto-erro.png` — `1d4 [Só GM]` seguido de `1d4` pública (auto-reset) e erro amigável para `1d20+99999` (`Ex.: 1d20 + 5.`)
  - `stress-09-iniciativa-validacao.png` — Botão `Adicionar` em português e `9999` ajustado visivelmente para `200`
  - `stress-10-notas-autosave.png` e `stress-10b-nota-confirmacao-excluir.png` — Salvamento automático (`Salvo` / `Salvo automaticamente`) e confirmação nomeando consequência
  - `stress-11-perfil-topo.png`, `stress-11-perfil-conta.png`, `stress-11b-excluir-conta-modal.png` — Contador `13/40`, `v1.1.0 (build 2)` e modal forte `Excluir conta` (`EXCLUIR`)

## Correções do Quadro — 3ª Rodada de Estresse (em andamento)
- `src/engine/boardHelpers.ts` (`normalizeLightRadii`, `layoutBoardTextBox`, `computeCenteredCamera`) e `src/lib/boardViewState.ts` (persistência de câmera, cena, camada, ferramenta e painel aberto/recolhido ao trocar de aba).
- `TokenLightInspectorModal.tsx`: raio brilhante nunca ultrapassa a penumbra, com aviso visível ao tentar passar ou quando a penumbra é reduzida abaixo do brilho.
- `TabletopCanvas.tsx` e `BoardTab.tsx`: texto longo quebra/trunca dentro da própria caixa com `clip` e dentro dos limites da cena (`maxLength={160}`), botão flutuante `Centralizar` enquadrando a cena na tela e estado da câmera/camada preservado ao trocar de aba.
