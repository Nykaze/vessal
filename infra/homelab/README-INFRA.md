# Infraestrutura do Vessal no Home Lab

## Inspeção inicial (Etapa 1 — somente leitura)

- **Aparelho:** Notebook Samsung `340XAA/350XAA/550XAA` (`x86_64`, 4 threads), hostname `umbrel`
- **Sistema operacional:** Debian GNU/Linux 13 (`trixie`) / UmbrelOS, kernel `6.12.113+deb13-amd64`
- **Acesso:** SSH sem senha (`umbrel@100.74.216.1`, chave `~/.ssh/id_ed25519_taverna`) via Tailscale (`taverna-do-mestre.rove-draco.ts.net`, LAN `192.168.0.111`)
- **Docker:** `28.5.0` com `Docker Compose v5.6.1` (usuário `umbrel` no grupo `docker`, sem precisar de `sudo`)
- **Recursos livres antes da instalação:**
  - **RAM:** `7.7 GiB` total / `4.3 GiB` disponíveis (`Swap: 5.8 GiB` / `4.8 GiB` livres)
  - **Disco:** `419 GB` total / `384 GB` livres (`8%` usado)
- **Serviços existentes (intocados):** `taverna-do-mestre-*` (porta `3000`), `nextcloud_*`, `immich_*` (`2283`), `pi-hole_server_1` (`53`), `tailscale_web_1` (`network_mode: host`), `vaultwarden_server_1`, `downtify_downtify_1`, `tor_proxy`, `nexo-bot`, `nexo-mysql`.
- **Exposição atual da Taverna:** Tailscale Funnel no container `tailscale_web_1`:
  - `https://taverna-do-mestre.rove-draco.ts.net` (`443`) → `http://127.0.0.1:3000`
- **Agendamento:** `crontab` não está instalado no host e `loginctl` tem `Linger=no` para `umbrel`, então o backup diário roda em um container dedicado leve (`vessal-backup`, `postgres:15-alpine`, `restart: unless-stopped`) dentro do próprio Compose.

## Plano de portas (zero colisão)

| Serviço | Bind no home lab | Exposição externa |
| --- | --- | --- |
| Kong API pública (`/auth/v1`, `/rest/v1`, `/realtime/v1`, `/storage/v1`) | `127.0.0.1:18000` | Tailscale Funnel HTTPS `:8443` → `https://taverna-do-mestre.rove-draco.ts.net:8443` |
| Kong Admin/Studio + `/pg` (protegido por `basic-auth`) | `0.0.0.0:13001` | **Não exposto** (apenas LAN / Tailscale) |
| Postgres (`vessal-db`) | `127.0.0.1:15432` | **Não exposto** (apenas loopback do host) |

## Pastas no home lab

- `/home/umbrel/vessal-supabase` (`chmod 700`): `docker-compose.yml`, `kong.yml`, `migrations/`, `scripts/`, `.env` (`chmod 600`, fora do Git)
- `/home/umbrel/vessal-backups` (`chmod 700`): dumps diários do Postgres, tarballs do Storage e `backup.log`
