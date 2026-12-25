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
- **Atual (home lab + cache offline):** `42.94 MB` (`45,024,365 bytes`, `+1.4 KB`), cold start: online `518–521 ms` (primeira pós-install `670 ms`, offline `466–469 ms`; média das 3 execuções iniciais `570 ms`, regime estável `~520 ms`).

## Pendências do Gabriel
1. Google Cloud Console: criar OAuth Client ID Web com callback `https://taverna-do-mestre.rove-draco.ts.net:8443/auth/v1/callback`, colar `GOTRUE_EXTERNAL_GOOGLE_ENABLED=true`, Client ID e Secret em `/home/umbrel/vessal-supabase/.env` e rodar `docker compose up -d auth`.
2. (Opcional) Microsoft Entra com o mesmo callback. Apple continua fora até pagar Apple Developer.
3. Fazer 1 login real com Google no Galaxy M12 em dados móveis (4G/5G) após ligar as chaves.
