# Vessal

Aplicativo mobile e tablet (Expo / React Native + Supabase self-hosted no home lab) para jogar RPG em grupo: campanhas, sistemas modulares definidos por dados, fichas sincronizadas, anotações com escopo, imagens privadas comprimidas e quadro visual com Skia.

- **Esquema de deep link:** `vessal://` (`vessal://auth/callback`, `vessal://join/<CODIGO>`)
- **Package Android / Bundle ID iOS:** `com.vessal.app`
- **Endereço público da API (home lab via Tailscale Funnel `:8443`):**
  ```text
  https://taverna-do-mestre.rove-draco.ts.net:8443
  ```
- **Painel administrativo (Supabase Studio):** apenas rede local / Tailscale (`http://192.168.0.111:13001` ou `http://100.74.216.1:13001`), protegido por Basic Auth. **Nunca exposto pela internet.**
- **Banco Postgres:** apenas loopback do home lab (`127.0.0.1:15432`). **Nunca exposto pela internet.**
- **Taverna do Mestre:** porta `:443` permanece 100% separada e intocada.

---

## 1. Login social (Google / Microsoft / Apple)

O servidor GoTrue está configurado com **e-mail e senha desabilitados no servidor** (`GOTRUE_EXTERNAL_EMAIL_ENABLED=false`) e **vínculo manual de contas ativo** (`GOTRUE_SECURITY_MANUAL_LINKING_ENABLED=true`).

Em todos os provedores, o **endereço de retorno (Authorized redirect URI)** é:

```text
https://taverna-do-mestre.rove-draco.ts.net:8443/auth/v1/callback
```

### 1.1 Google (obrigatório)
1. Acesse o [Google Cloud Console](https://console.cloud.google.com) e crie/selecione um projeto.
2. Em **APIs & Services → OAuth consent screen**:
   - Tipo: **External** → nome `Vessal`, seu e-mail de suporte → salve.
   - Escopos: adicione `openid`, `email` e `profile`.
   - Enquanto o app estiver em modo *Testing*, adicione o seu Gmail e os Gmails do grupo em **Test users**.
3. Em **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Tipo: **Web application**
   - Authorized redirect URIs:
     ```text
     https://taverna-do-mestre.rove-draco.ts.net:8443/auth/v1/callback
     ```
4. Copie o **Client ID** e o **Client Secret**.
5. No home lab (via SSH), edite `/home/umbrel/vessal-supabase/.env`:
   ```bash
   nano /home/umbrel/vessal-supabase/.env
   ```
   Preencha e salve:
   ```env
   GOTRUE_EXTERNAL_GOOGLE_ENABLED=true
   GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID=<seu-client-id>
   GOTRUE_EXTERNAL_GOOGLE_SECRET=<seu-client-secret>
   ```
6. Reinicie só o serviço de Auth:
   ```bash
   cd /home/umbrel/vessal-supabase && docker compose up -d auth
   ```
   Nenhuma mudança no código do app é necessária!

### 1.2 Microsoft / Outlook (opcional, gratuito)
1. No [Microsoft Entra admin center](https://entra.microsoft.com) → **App registrations → New registration** (`Vessal`, contas pessoais e organizacionais).
2. Redirect URI (**Web**): `https://taverna-do-mestre.rove-draco.ts.net:8443/auth/v1/callback`.
3. Crie um **Client secret** e copie o **Value** + o **Application (client) ID**.
4. Em `/home/umbrel/vessal-supabase/.env`, preencha `GOTRUE_EXTERNAL_AZURE_ENABLED=true`, `GOTRUE_EXTERNAL_AZURE_CLIENT_ID` e `GOTRUE_EXTERNAL_AZURE_SECRET`, depois rode `docker compose up -d auth`.

### 1.3 Apple (opcional)
Fora do escopo por enquanto porque exige assinatura ativa do **Apple Developer Program** (US$ 99/ano). Quando decidir ativar, crie App ID (`com.vessal.app`), Services ID e chave `.p8` apontando para o mesmo callback.

---

## 2. Backup automático e restauração (em linguagem simples)

O container `vessal-backup` roda todo dia às **03:30 UTC (00:30 BRT)**, salva o banco (`postgres-DATA.sql.gz`) e as imagens (`storage-DATA.tar.gz`) em `/home/umbrel/vessal-backups/` e apaga arquivos com mais de **14 dias**.

- **Conferir se o backup rodou:**
  ```bash
  tail -n 20 /home/umbrel/vessal-backups/backup.log
  ls -lh /home/umbrel/vessal-backups/
  ```
  Procure por linhas terminando com `OK: postgres-... storage-...`.
- **Rodar backup agora manualmente:**
  ```bash
  docker exec vessal-backup /bin/sh /scripts/backup.sh
  ```
- **Restaurar um backup (substitui banco e imagens atuais — faça um backup antes!):**
  ```bash
  cd /home/umbrel/vessal-supabase
  sh scripts/restore.sh /home/umbrel/vessal-backups/postgres-AAAA-MM-DD_HHMMSS.sql.gz /home/umbrel/vessal-backups/storage-AAAA-MM-DD_HHMMSS.tar.gz
  docker compose restart rest storage auth realtime
  ```

---

## 3. Operação no dia a dia

- **Ver status dos serviços:**
  ```bash
  cd /home/umbrel/vessal-supabase && docker compose ps
  ```
- **Reiniciar toda a pilha:**
  ```bash
  cd /home/umbrel/vessal-supabase && docker compose restart
  ```
  Todos os containers usam `restart: unless-stopped`, então voltam sozinhos se o notebook reiniciar.
- **Atualizar o Supabase com segurança:**
  1. Faça um backup manual (`docker exec vessal-backup /bin/sh /scripts/backup.sh`) e confira `OK` no log.
  2. Em `docker-compose.yml`, atualize as tags desejadas (sempre uma de cada vez quando possível).
  3. Rode `docker compose pull && docker compose up -d`.
  4. Verifique `docker compose ps` e `docker compose logs --tail 30`.
- **Se a internet da casa cair no meio da sessão:**
  - O app continua abrindo normalmente e exibe a **última campanha lida do cache local** em modo **somente leitura**, com um aviso claro no topo (`"Sem conexão com o servidor de casa — exibindo último cache local."`).
  - Assim que a internet (ou energia) voltar, o Tailscale Funnel reconecta sozinho em segundos; puxe a tela para baixo ou reabra a aba para voltar a sincronizar e editar.
- **Conferir o túnel público:**
  ```bash
  docker exec tailscale_web_1 tailscale funnel status
  ```
  A porta `443` é da Taverna do Mestre; a porta `8443` é da API do Vessal.

---

## 4. Segurança e build do app

- Na raiz do repositório, `.env` contém **apenas**:
  - `EXPO_PUBLIC_SUPABASE_URL=https://taverna-do-mestre.rove-draco.ts.net:8443`
  - `EXPO_PUBLIC_SUPABASE_ANON_KEY=<chave-publica-anon>` (nunca a `service_role`!)
- O `.env` e `*.keystore` estão no `.gitignore` e nunca são commitados.
- Testes unitários do motor modular:
  ```bash
  node --test tests/engine.test.mjs
  ```
- Build Android release local (Windows PowerShell) — **comando único de release**:
  ```powershell
  npm run release:android -- patch --notes "Resumo do que mudou"
  ```
  *(Também aceita `minor`, `major`, `1.2.0` explícito, `--keep-version` para recompilar a versão atual e `--no-build` para só atualizar os números.)*
  O script valida a keystore local, sobe `versionName` e `versionCode` em todos os arquivos (`package.json`, `app.json`, `android/app/build.gradle`, `strings.xml` e `src/config/appVersion.ts`), roda `npx tsc --noEmit`, gera o APK assinado `releases/vessal-vX.Y.Z-buildN.apk` (fora do Git) e registra a build no `HANDOFF.md`.

### Aviso importante sobre a keystore (assinatura do APK)
A chave que assina os APKs do Vessal fica em:
```text
C:\Users\gabs\.android\vessal-local.keystore
```
**Se você perder essa keystore, nenhum testador consegue atualizar o app por cima.** O Android bloqueia a instalação de um APK com assinatura diferente e obriga todo mundo a desinstalar o app (apagando sessão e cache local) para instalar de novo.

**Onde guardar backup (fora do Git, nunca commitar):**
1. Uma cópia na sua **nuvem privada** com senha forte e autenticação em 2 fatores (ex.: Google Drive / 1Password / Bitwarden).
2. Uma cópia em **pendrive** guardado ou na pasta segura `/home/umbrel/vessal-backups/` do home lab.

*(A pasta `releases/` e qualquer `*.keystore` estão no `.gitignore`.)*

### Atualização silenciosa (OTA — sem enviar APK novo)
O Vessal usa `expo-updates` apontando para o próprio home lab (`expo_updates_manifest` no Postgres), servindo o bundle e assets estáticos no GitHub Pages (`/vessal/ota/...`). A `runtimeVersion` fica travada à versão do APK para código novo nunca cair em binário incompatível.

- **Publicar uma atualização silenciosa:**
  ```powershell
  npm run ota:publish -- "Descrição curta do que mudou"
  ```
  O app baixa em segundo plano na próxima abertura e aplica automaticamente na abertura seguinte, mostrando um aviso discreto com o que mudou.

| Pode ir por atualização silenciosa (OTA) | Exige gerar e distribuir APK novo |
| --- | --- |
| Telas, textos e traduções | Nova biblioteca nativa |
| Layout, cores e ajustes visuais | Nova permissão no AndroidManifest |
| Correções em JavaScript / TypeScript | Troca de ícone ou splash screen |
| Modelos de sistema e fórmulas (JSON) | Atualização do Expo SDK / React Native |
