# Vessal — Handoff do Projeto

## Estado atual
- **App (Etapas 1–7 iniciais):** Concluído e validado localmente (`02c40c6`).
- **Home lab:** Etapa 2 concluída (10/10 containers `Up`/`healthy` com `unless-stopped`, 11 tabelas + RLS + bucket `vessal-media`, `3.0 GiB` RAM livre após restart). Iniciando Etapa 3.
- **Endereço público alvo da API:** `https://taverna-do-mestre.rove-draco.ts.net:8443`

## Hospedagem no Home Lab (Etapas 1–6)
- [x] Etapa 1 — Inspeção do home lab (`e5c904f`)
- [x] Etapa 2 — Supabase de produção em `/home/umbrel/vessal-supabase` (volumes nomeados `vessal_db_data`, `vessal_storage_data`, segredos gerados localmente `chmod 600`, `docker compose restart` provado, `3.0 GiB` RAM disponível)
- [ ] Etapa 3 — Exposição segura (Tailscale Funnel `:8443` só API; Studio/Postgres fechados)
- [ ] Etapa 4 — Login social real (Google; e-mail/senha bloqueado no servidor)
- [ ] Etapa 5 — Backup automático diário e teste real de restauração
- [ ] Etapa 6 — App apontando para casa, cache offline e prova final no Galaxy M12
