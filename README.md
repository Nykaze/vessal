# Vessal

Aplicativo mobile e tablet (Expo / React Native + Supabase) para jogar RPG em grupo: campanhas, sistemas modulares definidos por dados, fichas sincronizadas, anotações com escopo, imagens privadas comprimidas e quadro visual com Skia.

- **Esquema de deep link:** `vessal://`
- **Retorno OAuth:** `vessal://auth/callback`
- **Convite de campanha:** `vessal://join/<CODIGO>`
- **Package Android / Bundle ID iOS:** `com.vessal.app`
- **Backend:** 100% Supabase (Postgres + Auth social + Realtime + Storage). Nenhum servidor próprio.

---

## 1. Subir o projeto no Supabase (produção)

1. Acesse [supabase.com](https://supabase.com), crie um projeto novo (região mais próxima, ex.: `South America (São Paulo)`).
2. No painel do projeto, em **Project Settings → API**, copie:
   - **Project URL** (`https://<SEU-PROJECT-REF>.supabase.co`)
   - **anon / publishable key** (NUNCA use a `service_role` key no app!)
3. Na raiz deste repositório, copie `.env.example` para `.env`:
   ```bash
   cp .env.example .env
   ```
   Preencha com os dois valores acima. O arquivo `.env` está no `.gitignore` e nunca é commitado.
4. Aplique a migration inicial (`supabase/migrations/20260101000001_initial_schema.sql`):
   - **Via CLI:**
     ```bash
     npx supabase login
     npx supabase link --project-ref <SEU-PROJECT-REF>
     npx supabase db push
     ```
   - **Ou manual:** abra **SQL Editor → New Query**, cole o conteúdo de `supabase/migrations/20260101000001_initial_schema.sql` e clique em **Run**.
5. Em **Authentication → URL Configuration**:
   - **Site URL:** `vessal://auth/callback`
   - **Redirect URLs:** adicione `vessal://auth/callback` e `vessal://**`
6. Em **Authentication → Settings → User Signups / Account Linking**:
   - Ative **Enable Manual Linking** (permite vincular Google/Apple/Microsoft à mesma conta pelo app em **Perfil → Contas vinculadas**).
   - O Supabase já evita contas duplicadas automaticamente para provedores que confirmam o e-mail verificado (e a tabela `profiles` possui índice único em `lower(email)` como defesa extra).
7. **Desabilite login por e-mail/senha** em **Authentication → Sign In / Providers → Email** (o Vessal usa apenas login social).

---

## 2. Configurar provedores de login social

Em todos os provedores, o **endereço de retorno (callback)** que você cadastra no painel do provedor é:

```text
https://<SEU-PROJECT-REF>.supabase.co/auth/v1/callback
```

Substitua `<SEU-PROJECT-REF>` pelo identificador do seu projeto Supabase. O app já está pronto para Google, Apple e Microsoft — basta ativar e colar as chaves no Supabase, sem mudar código.

### 2.1 Google (obrigatório)
1. Abra o [Google Cloud Console](https://console.cloud.google.com) e crie/selecione um projeto.
2. Vá em **APIs & Services → OAuth consent screen**:
   - Escolha **External**, preencha nome (`Vessal`), e-mail de suporte e salve.
   - Adicione os escopos `openid`, `email` e `profile`.
   - Enquanto o app estiver em modo *Testing*, adicione os e-mails Gmail do grupo em **Test users**.
3. Vá em **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized redirect URIs:
     ```text
     https://<SEU-PROJECT-REF>.supabase.co/auth/v1/callback
     ```
4. Copie **Client ID** e **Client Secret**.
5. No Supabase: **Authentication → Sign In / Providers → Google** → ative, cole **Client ID** e **Client Secret** e salve.

### 2.2 Microsoft / Outlook (opcional, gratuito)
1. Abra o [Microsoft Entra admin center](https://entra.microsoft.com) (ou Azure Portal → App registrations).
2. Clique em **New registration**:
   - Name: `Vessal`
   - Supported account types: **Accounts in any organizational directory and personal Microsoft accounts**
   - Redirect URI: plataforma **Web**, valor:
     ```text
     https://<SEU-PROJECT-REF>.supabase.co/auth/v1/callback
     ```
3. Copie o **Application (client) ID**.
4. Em **Certificates & secrets → New client secret**, crie um segredo e copie o **Value** (não o Secret ID).
5. Em **API permissions**, garanta `openid`, `email` e `profile` (Microsoft Graph).
6. No Supabase: **Authentication → Sign In / Providers → Azure** → ative, cole **Client ID**, **Secret** e em **Azure Tenant URL** coloque:
   ```text
   https://login.microsoftonline.com/common
   ```
7. Salve.

### 2.3 Apple (opcional — exige conta Apple Developer paga)
> **Nota:** Configurar *Sign in with Apple* exige assinatura ativa do **Apple Developer Program** (US$ 99/ano).

1. No [Apple Developer Portal](https://developer.apple.com/account), em **Certificates, Identifiers & Profiles**:
   - Crie um **App ID** com bundle ID `com.vessal.app` e habilite **Sign in with Apple**.
   - Crie um **Services ID** (ex.: `com.vessal.app.auth`), habilite **Sign in with Apple → Configure**:
     - Primary App ID: `com.vessal.app`
     - Domains: `<SEU-PROJECT-REF>.supabase.co`
     - Return URLs: `https://<SEU-PROJECT-REF>.supabase.co/auth/v1/callback`
   - Em **Keys**, crie uma nova chave com **Sign in with Apple**, baixe o arquivo `.p8` e anote o **Key ID** e o **Team ID**.
2. Gere o **Secret Key (JWT)** exigido pelo Supabase (ferramenta oficial no docs do Supabase Auth Apple) usando o `.p8`, `Team ID`, `Key ID` e o `Services ID`.
3. No Supabase: **Authentication → Sign In / Providers → Apple** → ative, cole o **Services ID** em Client IDs e o JWT em Secret Key.

---

## 3. Desenvolvimento local com Supabase CLI

Para validar tudo sem projeto na nuvem:

```bash
# Requer Docker Desktop rodando
npx supabase start
npx supabase status
```

Copie `API URL` e `anon key` exibidos por `npx supabase status` para o `.env` local.
Para usar com o celular Android conectado via USB (`adb`):

```bash
adb reverse tcp:54321 tcp:54321
```

Script de verificação de RLS, vínculo de contas e concorrência:

```bash
node scripts/verify-stage1.mjs
```

---

## 4. Testes unitários do motor modular

```bash
node --test tests/engine.test.mjs
```

---

## 5. Build Android local (Galaxy M12 / arm64)

No Windows PowerShell, aponte para JDK 17 e Android SDK:

```powershell
$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-17.0.21.9-hotspot"
$env:ANDROID_HOME = "C:\Users\gabs\AppData\Local\Android\Sdk"
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
cd android
.\gradlew.bat assembleRelease
```

---

## 6. Segurança e dados

- **Nenhuma chave secreta (`service_role`) vai para o aplicativo ou Git.**
- **RLS ativa em todas as tabelas** desde a primeira migration:
  - Jogador **nunca** lê ficha `gm_only` (monstros/NPCs privados), anotação `scope = 'gm'`, elemento de quadro `layer = 'gm'` nem imagem `gm_only` no Storage — nem via API REST direta.
  - Mestre **nunca** lê anotação `scope = 'personal'` de outro usuário.
- **Armazenamento de sessão:** `expo-secure-store` (Android Keystore / iOS Keychain), em blocos de 1800 bytes para suportar JWTs maiores sem truncamento.
- **Imagens:** bucket privado (`vessal-media`), limite de 5 MB, tipos permitidos `image/jpeg`, `image/png`, `image/webp`, leitura apenas via URL assinada.
- **Concorrência:** escrita otimista usando coluna `version`; conflitos preservam o rascunho local de quem editava.
