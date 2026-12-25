# Vessal — Handoff do Projeto

## Estado atual
- **Todas as 7 etapas concluídas e validadas no Galaxy M12 (`RQ8RA012VGL`)** ✅
- **Repositório:** `D:\Projetos\Vessal` (totalmente independente)
- **Esquema de deep link:** `vessal://` (`vessal://auth/callback`, `vessal://join/<CODIGO>`)
- **Backend validado:** Supabase CLI local (`http://127.0.0.1:54321`, Postgres 15) — migrations prontas para produção em `supabase/migrations/`.

## Etapas concluídas
- [x] Etapa 1 — Fundação (`a7740da`): Expo SDK 58, login social OAuth (Google, Apple, Microsoft), migrations RLS/Realtime/Storage, README completo, provas RLS + vínculo multi-provedor + concorrência.
- [x] Etapa 2 — Campanhas e membros (`304e6c1`): criar campanha, convite por código/link (`vessal://join/<CODIGO>`), papéis GM/player, workspace 4 abas (bottom bar celular / rail lateral tablet).
- [x] Etapa 3 — Sistema modular e fichas (`dfb0f28`): motor de fórmulas seguro sem `eval`, rolador de dados, 2 sistemas 100% em dados (`Vice & Ruas` e `Última Natal`), `tests/engine.test.mjs` 6/6 verdes, `SystemTab`, `CharacterSheet`, `CharactersTab`.
- [x] Etapa 4 — Anotações (`95fb1a5`): `campaign`/`gm`/`personal`, Realtime, concorrência otimista preservando rascunho.
- [x] Etapa 5 — Imagens (`b6f7530`): `expo-image`, `expo-image-picker`, `expo-image-manipulator`, compressão + miniatura, Storage privado `vessal-media` + URL assinada, fix `20260101000002_fix_storage_policy.sql`.
- [x] Etapa 6 — Quadro visual Skia (`7be5995`): `TabletopCanvas.tsx`, `BoardTab.tsx`, `scenes.ts`, grade + culling + névoa `dstOut` + traço + texto + régua + camada GM; `react-native-reanimated` removido para leveza.
- [x] Etapa 7 — Módulos, leveza, APK release e validação final: `initiative.ts`, `DiceDrawer.tsx`, `InitiativeDrawer.tsx`, `ModulesSettingsModal.tsx`, `verify-stage7.mjs` verde, medições no M12 e capturas celular + largura de tablet (`wm size/density` restaurados para `720x1600`/`300`).

## Métricas reais no Galaxy M12 (`SM-M127F`, `arm64-v8a`, Hermes + R8 + shrinkResources)
- **Tamanho do APK:** `42.94 MB` (`45,022,913 bytes`)
- **Abertura a frio (3x):** `526 ms`, `519 ms`, `521 ms` → **média `522 ms`**
- **Memória com cena cheia (`Doca 4 — Emboscada`, 20 elementos no Skia):**
  - `TOTAL PSS`: `173,929 KB` (`173.9 MB`)
  - `Native Heap`: `36.4 MB`
  - `Dalvik Heap`: `15.3 MB`
  - `Graphics`: `46.0 MB`

## Pendências do Gabriel (painéis externos)
Ver passo a passo exato em `README.md`:
1. Criar projeto no Supabase, aplicar as 2 migrations (`supabase/migrations/`), configurar `.env` local (só `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY`), ativar **Enable Manual Linking**, adicionar `vessal://auth/callback` e `vessal://**` em Redirect URLs e desabilitar login por e-mail/senha.
2. Google Cloud Console (obrigatório): OAuth Client ID Web com callback `https://<PROJECT-REF>.supabase.co/auth/v1/callback` e colar no Supabase.
3. Microsoft Entra (opcional, gratuito): App registration Web com mesmo callback + tenant `https://login.microsoftonline.com/common`.
4. Apple Developer (opcional — exige conta paga US$ 99/ano): App ID + Services ID + `.p8` JWT.
