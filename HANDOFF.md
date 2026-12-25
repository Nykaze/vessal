# Vessal — Handoff do Projeto

## Estado atual
- **Etapa concluída:** Etapa 2 — Campanhas e membros ✅
- **Próxima etapa:** Etapa 3 — Sistema modular e fichas
- **Repositório:** `D:\Projetos\Vessal` (branch `main`, totalmente independente)
- **Esquema de deep link:** `vessal://` (`vessal://auth/callback`, `vessal://join/<CODIGO>`)
- **Backend validado:** Supabase CLI local (`http://127.0.0.1:54321`, Postgres 15).

## Etapas
- [x] Etapa 1 — Fundação (Expo SDK 58, login social OAuth Google/Apple/Microsoft, migrations RLS/Realtime/Storage, README, provas RLS + vínculo multi-provedor + concorrência, APK release `26.54 MB` no Galaxy M12)
- [x] Etapa 2 — Campanhas e membros (`create_campaign`, `join_campaign_by_code`, `regenerate_invite_code`, bloqueio de auto-promoção, deep link `vessal://join/<CODIGO>` abrindo modal pré-preenchido no M12, lista master-detail no tablet, workspace com 4 abas Fichas/Quadro/Anotações/Sistema com barra inferior no celular e rail lateral no tablet, `MembersModal`, `adb install -r` preservando login em `SecureStore`)
- [ ] Etapa 3 — Sistema modular e fichas
- [ ] Etapa 4 — Anotações
- [ ] Etapa 5 — Imagens
- [ ] Etapa 6 — Quadro visual (Skia)
- [ ] Etapa 7 — Módulos, leveza, APK e validação final

## Notas de polimento aplicadas após inspeção visual no M12
- `LoginScreen`: ajuste `numberOfLines={1}` + `adjustsFontSizeToFit` para "Continuar com Microsoft" caber em 1 linha.
- `CampaignsScreen`: botões "Nova mesa" / "Por código" em 1 linha no celular 360dp.
- `CampaignWorkspaceScreen`: no celular, ícone compacto de Membros (48×48dp) no header para dar espaço ao título da campanha; badge `Mestre`/`Jogador` preservado no subtítulo (e completo no tablet).
