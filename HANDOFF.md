# Vessal — Handoff do Projeto

## Estado atual
- **App (Etapas 1–7 iniciais):** Concluído e validado localmente (`02c40c6`).
- **Home lab — Etapa em andamento:** Etapa 1 concluída (inspeção somente leitura); iniciando Etapa 2 (Supabase self-hosted no home lab).
- **Endereço público alvo da API:** `https://taverna-do-mestre.rove-draco.ts.net:8443` (Tailscale Funnel `:8443`, sem tocar na porta `:443` da Taverna).

## App inicial (Etapas 1–7 — concluídas)
- [x] `a7740da` Etapa 1 — Fundação
- [x] `304e6c1` Etapa 2 — Campanhas e membros
- [x] `dfb0f28` Etapa 3 — Sistema modular e fichas
- [x] `95fb1a5` Etapa 4 — Anotações
- [x] `b6f7530` Etapa 5 — Imagens
- [x] `7be5995` Etapa 6 — Quadro visual Skia (`42.94 MB`, cold start `522 ms`, `TOTAL PSS 173.9 MB`)
- [x] `02c40c6` Etapa 7 — Módulos, medições e capturas finais

## Hospedagem no Home Lab (Etapas 1–6)
- [x] Etapa 1 — Inspeção do home lab (`umbrel`, Debian 13, Docker `28.5.0`, Compose `v5.6.1`, `4.3 GiB` RAM livre, `384 GB` disco livre, Funnel na `:443` para Taverna → Vessal usará `:8443`)
- [ ] Etapa 2 — Supabase de produção no home lab (`/home/umbrel/vessal-supabase`)
- [ ] Etapa 3 — Exposição segura (Funnel `:8443` só API; Studio/Postgres fechados)
- [ ] Etapa 4 — Login social real (Google; e-mail/senha bloqueado no servidor)
- [ ] Etapa 5 — Backup automático diário e teste real de restauração
- [ ] Etapa 6 — App apontando para casa, cache offline e prova final no Galaxy M12
