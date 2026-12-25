import { createClient, type Session } from '@supabase/supabase-js';

declare const __VESSAL_SUPABASE_URL__: string;
declare const __VESSAL_SUPABASE_ANON_KEY__: string;

type FeedbackKind = 'bug' | 'suggestion' | 'praise';
type FeedbackStatus = 'received' | 'reviewing' | 'resolved' | 'declined';

interface FeedbackRow {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  kind: FeedbackKind;
  title: string;
  description: string;
  screenshot_path: string | null;
  app_version: string;
  device_model: string;
  os_info: string;
  status: FeedbackStatus;
  admin_reply: string | null;
  replied_at: string | null;
  created_at: string;
  updated_at: string;
}

const KIND_LABELS: Record<FeedbackKind, string> = {
  bug: 'Bug',
  suggestion: 'Sugestão',
  praise: 'Elogio',
};

const STATUS_LABELS: Record<FeedbackStatus, string> = {
  received: 'Recebido',
  reviewing: 'Em análise',
  resolved: 'Resolvido',
  declined: 'Recusado',
};

const supabase = createClient(__VESSAL_SUPABASE_URL__, __VESSAL_SUPABASE_ANON_KEY__, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'implicit',
  },
});

const appEl = document.getElementById('app')!;

let currentSession: Session | null = null;
let allRows: FeedbackRow[] = [];
let signedUrlCache = new Map<string, string>();
let filterStatus: 'all' | FeedbackStatus = 'all';
let filterKind: 'all' | FeedbackKind = 'all';
let saveNoticeMap = new Map<string, { text: string; isErr?: boolean }>();

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderLoading(msg = 'Verificando acesso...'): void {
  appEl.innerHTML = `
    <div class="center-screen">
      <div class="auth-card">
        <span class="brand-tag">Vessal Admin</span>
        <p>${esc(msg)}</p>
      </div>
    </div>
  `;
}

function renderLogin(errorMsg?: string): void {
  appEl.innerHTML = `
    <div class="center-screen">
      <div class="auth-card">
        <span class="brand-tag">Acesso restrito</span>
        <h1>Painel do Gabriel</h1>
        <p>Gerencie os feedbacks dos testadores do Vessal. Nenhum dado é exibido sem login aprovado.</p>
        ${errorMsg ? `<p class="err-note">${esc(errorMsg)}</p>` : ''}
        <button id="btn-google" class="btn btn-primary" type="button">Entrar com Google</button>
      </div>
    </div>
  `;
  document.getElementById('btn-google')?.addEventListener('click', async () => {
    const redirectTo = window.location.origin + window.location.pathname;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    });
    if (error) renderLogin(error.message);
  });
}

function renderDenied(email: string): void {
  appEl.innerHTML = `
    <div class="center-screen">
      <div class="auth-card">
        <span class="brand-tag">Acesso negado</span>
        <h1>Conta não autorizada</h1>
        <p>A conta <strong>${esc(email || 'atual')}</strong> não está na lista de administradores do Vessal. Nenhum feedback foi carregado.</p>
        <button id="btn-logout-denied" class="btn btn-danger" type="button">Sair</button>
      </div>
    </div>
  `;
  document.getElementById('btn-logout-denied')?.addEventListener('click', async () => {
    await supabase.auth.signOut();
    allRows = [];
    renderLogin();
  });
}

function openLightbox(url: string): void {
  const overlay = document.createElement('div');
  overlay.className = 'lightbox';
  overlay.innerHTML = `<img src="${esc(url)}" alt="Captura de tela do feedback" />`;
  overlay.addEventListener('click', () => overlay.remove());
  document.body.appendChild(overlay);
}

async function loadSignedUrls(rows: FeedbackRow[]): Promise<void> {
  const missing = rows
    .map((r) => r.screenshot_path)
    .filter((p): p is string => typeof p === 'string' && p.length > 0 && !signedUrlCache.has(p));

  await Promise.all(
    missing.map(async (path) => {
      const { data } = await supabase.storage
        .from('vessal-feedback')
        .createSignedUrl(path, 3600);
      if (data?.signedUrl) signedUrlCache.set(path, data.signedUrl);
    })
  );
}

async function loadFeedbacks(): Promise<void> {
  const { data, error } = await supabase
    .from('app_feedback')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    appEl.innerHTML = `
      <div class="center-screen">
        <div class="auth-card">
          <span class="brand-tag">Erro</span>
          <p class="err-note">${esc(error.message)}</p>
          <button id="btn-retry" class="btn btn-secondary" type="button">Tentar novamente</button>
        </div>
      </div>
    `;
    document.getElementById('btn-retry')?.addEventListener('click', () => loadFeedbacks());
    return;
  }

  allRows = (data ?? []) as FeedbackRow[];
  await loadSignedUrls(allRows);
  renderDashboard();
}

function renderDashboard(): void {
  const filtered = allRows.filter((row) => {
    if (filterStatus !== 'all' && row.status !== filterStatus) return false;
    if (filterKind !== 'all' && row.kind !== filterKind) return false;
    return true;
  });

  const totalCount = allRows.length;
  const openCount = allRows.filter((r) => r.status === 'received' || r.status === 'reviewing').length;
  const bugCount = allRows.filter((r) => r.kind === 'bug').length;
  const resolvedCount = allRows.filter((r) => r.status === 'resolved').length;

  const cardsHtml =
    filtered.length === 0
      ? `<div class="empty-state">Nenhum feedback encontrado com os filtros selecionados.</div>`
      : filtered
          .map((row) => {
            const shotUrl = row.screenshot_path ? signedUrlCache.get(row.screenshot_path) : null;
            const dateStr = new Date(row.created_at).toLocaleString('pt-BR');
            const notice = saveNoticeMap.get(row.id);
            return `
              <article class="fb-card" data-id="${esc(row.id)}">
                <div class="fb-head">
                  <h2 class="fb-title">${esc(row.title)}</h2>
                  <div class="badges">
                    <span class="badge badge-${esc(row.kind)}">${esc(KIND_LABELS[row.kind])}</span>
                    <span class="badge badge-${esc(row.status)}">${esc(STATUS_LABELS[row.status])}</span>
                  </div>
                </div>
                <div class="fb-meta">
                  <span><strong>De:</strong> ${esc(row.user_name || 'Usuário')} (${esc(row.user_email || '—')})</span>
                  <span><strong>Versão:</strong> ${esc(row.app_version || '—')}</span>
                  <span><strong>Aparelho:</strong> ${esc(row.device_model || '—')} · ${esc(row.os_info || '—')}</span>
                  <span><strong>Data:</strong> ${esc(dateStr)}</span>
                </div>
                <p class="fb-desc">${esc(row.description)}</p>
                ${
                  shotUrl
                    ? `<img class="fb-shot" src="${esc(shotUrl)}" alt="Captura de ${esc(row.title)}" data-shot="${esc(shotUrl)}" />`
                    : row.screenshot_path
                      ? `<span class="topbar-sub">Captura privada indisponível.</span>`
                      : ''
                }
                <div class="fb-actions">
                  <textarea class="reply-input" placeholder="Escreva uma resposta para aparecer no app do testador...">${esc(row.admin_reply ?? '')}</textarea>
                  <div class="fb-action-row">
                    <label>
                      Estado:
                      <select class="status-select">
                        ${(['received', 'reviewing', 'resolved', 'declined'] as FeedbackStatus[])
                          .map(
                            (st) =>
                              `<option value="${st}" ${row.status === st ? 'selected' : ''}>${STATUS_LABELS[st]}</option>`
                          )
                          .join('')}
                      </select>
                    </label>
                    <div style="display:flex;align-items:center;gap:10px;">
                      ${
                        notice
                          ? `<span class="${notice.isErr ? 'err-note' : 'save-note'}">${esc(notice.text)}</span>`
                          : ''
                      }
                      <button class="btn btn-primary btn-save" type="button">Salvar resposta</button>
                    </div>
                  </div>
                </div>
              </article>
            `;
          })
          .join('');

  appEl.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <div>
          <h1>Painel de Feedback — Vessal</h1>
          <div class="topbar-sub">Conectado como ${esc(currentSession?.user.email ?? '')}</div>
        </div>
        <div class="topbar-right">
          <button id="btn-refresh" class="btn btn-secondary" type="button">Atualizar</button>
          <button id="btn-logout" class="btn btn-danger" type="button">Sair</button>
        </div>
      </header>

      <section class="stats">
        <div class="stat-card"><div class="stat-label">Total</div><div class="stat-value">${totalCount}</div></div>
        <div class="stat-card"><div class="stat-label">Pendentes</div><div class="stat-value">${openCount}</div></div>
        <div class="stat-card"><div class="stat-label">Bugs</div><div class="stat-value">${bugCount}</div></div>
        <div class="stat-card"><div class="stat-label">Resolvidos</div><div class="stat-value">${resolvedCount}</div></div>
      </section>

      <section class="filters">
        <label>
          Estado:
          <select id="filter-status">
            <option value="all" ${filterStatus === 'all' ? 'selected' : ''}>Todos</option>
            <option value="received" ${filterStatus === 'received' ? 'selected' : ''}>Recebido</option>
            <option value="reviewing" ${filterStatus === 'reviewing' ? 'selected' : ''}>Em análise</option>
            <option value="resolved" ${filterStatus === 'resolved' ? 'selected' : ''}>Resolvido</option>
            <option value="declined" ${filterStatus === 'declined' ? 'selected' : ''}>Recusado</option>
          </select>
        </label>
        <label>
          Tipo:
          <select id="filter-kind">
            <option value="all" ${filterKind === 'all' ? 'selected' : ''}>Todos</option>
            <option value="bug" ${filterKind === 'bug' ? 'selected' : ''}>Bug</option>
            <option value="suggestion" ${filterKind === 'suggestion' ? 'selected' : ''}>Sugestão</option>
            <option value="praise" ${filterKind === 'praise' ? 'selected' : ''}>Elogio</option>
          </select>
        </label>
      </section>

      <main class="list">${cardsHtml}</main>
    </div>
  `;

  document.getElementById('btn-refresh')?.addEventListener('click', () => loadFeedbacks());
  document.getElementById('btn-logout')?.addEventListener('click', async () => {
    await supabase.auth.signOut();
    allRows = [];
    renderLogin();
  });
  document.getElementById('filter-status')?.addEventListener('change', (ev) => {
    filterStatus = (ev.target as HTMLSelectElement).value as 'all' | FeedbackStatus;
    renderDashboard();
  });
  document.getElementById('filter-kind')?.addEventListener('change', (ev) => {
    filterKind = (ev.target as HTMLSelectElement).value as 'all' | FeedbackKind;
    renderDashboard();
  });

  appEl.querySelectorAll('.fb-shot').forEach((img) => {
    img.addEventListener('click', () => {
      const url = img.getAttribute('data-shot');
      if (url) openLightbox(url);
    });
  });

  appEl.querySelectorAll('.fb-card').forEach((card) => {
    const id = card.getAttribute('data-id')!;
    const btn = card.querySelector('.btn-save') as HTMLButtonElement | null;
    const statusSel = card.querySelector('.status-select') as HTMLSelectElement | null;
    const replyEl = card.querySelector('.reply-input') as HTMLTextAreaElement | null;

    btn?.addEventListener('click', async () => {
      if (!statusSel || !replyEl) return;
      btn.disabled = true;
      const nextStatus = statusSel.value as FeedbackStatus;
      const replyText = replyEl.value.trim();

      const { data, error } = await supabase
        .from('app_feedback')
        .update({
          status: nextStatus,
          admin_reply: replyText || null,
          replied_at: replyText ? new Date().toISOString() : null,
          replied_by: currentSession?.user.id ?? null,
        })
        .eq('id', id)
        .select('*')
        .single();

      btn.disabled = false;
      if (error || !data) {
        saveNoticeMap.set(id, { text: error?.message ?? 'Falha ao salvar.', isErr: true });
      } else {
        allRows = allRows.map((r) => (r.id === id ? (data as FeedbackRow) : r));
        saveNoticeMap.set(id, { text: 'Salvo!' });
      }
      renderDashboard();
    });
  });
}

async function handleSession(session: Session | null): Promise<void> {
  currentSession = session;
  if (!session) {
    allRows = [];
    renderLogin();
    return;
  }

  renderLoading('Verificando permissão de administrador...');
  const { data: isAdmin, error } = await supabase.rpc('is_app_admin');
  if (error || isAdmin !== true) {
    allRows = [];
    renderDenied(session.user.email ?? '');
    return;
  }

  await loadFeedbacks();
}

async function boot(): Promise<void> {
  renderLoading('Iniciando painel...');

  // Lê explicitamente tokens do hash OAuth (mais robusto entre versões do supabase-js)
  if (window.location.hash.includes('access_token=')) {
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');
    if (accessToken && refreshToken) {
      await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      window.history.replaceState(null, '', window.location.pathname);
    }
  }

  const { data } = await supabase.auth.getSession();
  await handleSession(data.session);

  supabase.auth.onAuthStateChange((_event, session) => {
    if (session?.access_token === currentSession?.access_token) return;
    handleSession(session);
  });
}

boot();
