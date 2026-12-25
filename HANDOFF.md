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

## VTT Profissional + Telão Web (em andamento)
- [x] **Bloco 1 — Modelo de dados e RLS:** migration `20260101000003_vtt_scene_model.sql` aplicada no Postgres do home lab (`scenes` com grade quadrada/hex, offset, opacidade, escuridão, névoa e colisão; `scene_elements` com `asset_id` e `type='light'`; `scene_walls` 100% GM-only + espelho sanitizado `scene_walls_player` mascarando portas secretas por trigger; `scene_fog_explored`; `campaigns.display_code` + `table_displays` + `table_display_media` + RPCs seguras). Provado 10/10 na API HTTPS real via `scripts/verify-vtt-bloco1.mjs`.
- [x] **Bloco 2 — Editor do mestre:** `WallInspectorModal`, `SceneSettingsModal`, `TokenLightInspectorModal`, editor ponto a ponto de paredes/portas/janelas/portas secretas/terreno no `TabletopCanvas` (snap na grade + snap magnético de vértice, fechar sala, desfazer), barra flutuante de toque rápido em portas durante o jogo (abrir/fechar/trancar/revelar), grade quadrada e hexagonal com offset/opacidade, tokens com imagem/rotação/tamanho/barra de vida/visão/luz e fontes de luz soltas. Typecheck 0 erros.
- [x] **Bloco 3 — Motor de visibilidade:** `src/engine/visibility.ts` (raycasting clássico puro, fechamento de frestas em cantos `< 0.75px`, interseções em T, proteção para token encostado em parede, `VisibilityCache` LRU por assinatura de paredes) e `src/engine/movement.ts` (colisão com deslizamento tangencial + snap quadrado/hex). 8/8 testes passaram em `scripts/test-visibility.mjs`. Benchmark 200 segmentos + 8 luzes: **11.89 ms frio (1.49 ms/luz)** e **0.038 ms quente**. Typecheck 0 erros.
- [x] **Bloco 4 — Luz, escuridão e névoa em 3 estados:** `src/engine/sceneLighting.ts` (puro/compartilhável) + composição Skia no `TabletopCanvas` na ordem `mapa → grade → tokens → luzes/escuridão → névoa → interface`. Luz radial suave dentro do polígono visível (tremulação opcional só cria timer quando ligada), visão no escuro, névoa em 3 estados (preto não explorado, memória escurecida, claro visível agora), GM com névoa translúcida + revelar/cobrir manual gravando em `scene_fog_explored`, memória automática simplificada com debounce (`450 ms`) e `TokenAvatarImage` memoizado (`PathBuilder`). Typecheck 0 erros.
- [x] **Bloco 5 — Movimento e sincronização Realtime:** colisão de paredes/janelas em tempo real durante o arrasto (com visão e luz acompanhando o dedo), snap quadrado/hex com revalidação de colisão ao soltar, broadcast efêmero de arrasto (`80 ms`), assinaturas incrementais com guarda de versão (`scene_elements`, `scene_walls`, `scene_walls_player`) e reconciliação de conflito para a posição autoritativa do servidor. Provado em `scripts/verify-vtt-bloco5.mjs` contra WSS do home lab (porta aberta recebida em tempo real + conflito simultâneo GM/jogador com 1 vencedor, 1 reconciliado, 0 duplicatas). Typecheck 0 erros.
- [x] **Bloco 6 — Telão Web no GitHub Pages:** modal `DisplaysModal` no app (código curto da mesa, copiar link, aprovar/revogar, toggle seguir câmera) + projeto estático enxuto `web-display/` reaproveitando `src/engine/visibility.ts` e `src/engine/sceneLighting.ts` (**267.9 KB** total) + workflow `.github/workflows/deploy-display.yml`. Publicado em `https://nykaze.github.io/vessal/`.

## Pendências do Gabriel
1. Google Cloud Console: criar OAuth Client ID Web com callback `https://taverna-do-mestre.rove-draco.ts.net:8443/auth/v1/callback`, colar `GOTRUE_EXTERNAL_GOOGLE_ENABLED=true`, Client ID e Secret em `/home/umbrel/vessal-supabase/.env` e rodar `docker compose up -d auth`.
2. (Opcional) Microsoft Entra com o mesmo callback. Apple continua fora até pagar Apple Developer.
3. Fazer 1 login real com Google no Galaxy M12 em dados móveis (4G/5G) após ligar as chaves.
