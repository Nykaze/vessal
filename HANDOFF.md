# Vessal — Handoff do Projeto

## Estado atual
- **Etapa concluída:** Etapa 1 — Fundação ✅
- **Próxima etapa:** Etapa 2 — Campanhas e membros
- **Repositório:** `D:\Projetos\Vessal` (branch `main`, totalmente independente de outros projetos)
- **Esquema de deep link:** `vessal://` (`vessal://auth/callback`, `vessal://join/<CODIGO>`)
- **Backend validado:** Supabase CLI local (`http://127.0.0.1:54321`, Postgres 15, Docker 29.9.2).

## Etapas
- [x] Etapa 1 — Fundação (Expo SDK 58, navegação nativa, login social OAuth Google/Apple/Microsoft, migrations completas com RLS/Realtime/Storage, README passo a passo, provas RLS + vínculo multi-provedor + concorrência, APK release `26.54 MB` validado no Galaxy M12 com deep link e persistência em `SecureStore`, cold start `466 ms`)
- [ ] Etapa 2 — Campanhas e membros
- [ ] Etapa 3 — Sistema modular e fichas
- [ ] Etapa 4 — Anotações
- [ ] Etapa 5 — Imagens
- [ ] Etapa 6 — Quadro visual (Skia)
- [ ] Etapa 7 — Módulos, leveza, APK e validação final

## Notas de ambiente e build
- Expo SDK 58 (`expo ~58.1.5`, `react 19.3.0`, `react-native 0.88.2`, `typescript ~6.0.3`)
- JDK 17: `C:\Program Files\Eclipse Adoptium\jdk-17.0.21.9-hotspot`
- Android SDK: `C:\Users\gabs\AppData\Local\Android\Sdk` (instalado `cmake;3.31.6` para evitar MAX_PATH no Windows + `buildStagingDirectory file("D:/vx")`)
- Dispositivo validado: Galaxy M12 (`RQ8RA012VGL`, `SM-M127F`, Android 13, `arm64-v8a`, `720x1600`, density 300)
- Keystore local: `android/app/vessal-local.keystore` (fora do Git)
