# Vessal — Handoff do Projeto

## Estado atual
- **App (Etapas 1–7 iniciais):** Concluído e validado localmente (`02c40c6`).
- **Home lab:** Etapas 1, 2, 3 e 4 concluídas; iniciando Etapa 5 (backup diário e teste real de restauração).
- **Endereço público final da API:** `https://taverna-do-mestre.rove-draco.ts.net:8443` (Tailscale Funnel `:8443`, TLS válido, Taverna `:443` intacta).

## Hospedagem no Home Lab (Etapas 1–6)
- [x] Etapa 1 — Inspeção do home lab (`e5c904f`)
- [x] Etapa 2 — Supabase de produção em `/home/umbrel/vessal-supabase` (`6e86180`)
- [x] Etapa 3 — Exposição segura: Funnel `:8443` só API (`209.177.145.97` relay público: `/auth/v1/health` = 200, `/` = 404, `/pg` = 404, portas `13001`/`15432`/`5432` fechadas; Studio LAN com Basic Auth 401/200)
- [x] Etapa 4 — Login social: `signup` = 400 e `token?grant_type=password` = 422 (`email_provider_disabled`), passo a passo Google pronto no `README.md` com callback `https://taverna-do-mestre.rove-draco.ts.net:8443/auth/v1/callback`
- [ ] Etapa 5 — Backup automático diário e teste real de restauração
- [ ] Etapa 6 — App apontando para casa, cache offline e prova final no Galaxy M12
