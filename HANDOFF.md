# Vessal — Handoff do Projeto

## Estado atual
- **Home lab:** Etapas 1 a 5 concluídas! Iniciando Etapa 6 (app apontando para casa + cache offline de leitura + prova final no Galaxy M12).
- **Endereço público final da API:** `https://taverna-do-mestre.rove-draco.ts.net:8443`

## Hospedagem no Home Lab (Etapas 1–6)
- [x] Etapa 1 — Inspeção do home lab (`e5c904f`)
- [x] Etapa 2 — Supabase de produção em `/home/umbrel/vessal-supabase` (`6e86180`)
- [x] Etapa 3 — Exposição segura: Funnel `:8443` só API (`c07ae50`)
- [x] Etapa 4 — Login social Google pronto; e-mail/senha bloqueado no servidor (`c07ae50`)
- [x] Etapa 5 — Backup diário `03:30 UTC` + retenção 14 dias + restauração provada em container descartável (`campaigns=1`, `characters=2`, `notes=2`, `scenes=1`, `scene_elements=2`, `assets=1` + arquivo PNG real do Storage). Corrigido `restore.sh` para usar `-U supabase_admin`.
- [ ] Etapa 6 — App apontando para casa, cache offline e prova final no Galaxy M12
