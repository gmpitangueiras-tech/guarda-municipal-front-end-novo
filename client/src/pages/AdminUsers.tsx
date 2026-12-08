import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Eye, KeyRound, LoaderCircle, LockKeyhole, Mail, Pencil, Power, RefreshCw, Save, ShieldCheck, UserPlus, UserRound, X } from "lucide-react";
import type { PerfilFuncional } from "@/lib/auth";
import { AdminUsersError, getAdminUser, listAdminUsers, updateAdminUser, type AdminUserDetail, type AdminUserListItem } from "@/lib/adminUsers";
import { AdminGovernanceError, createAdminUser, requestAdminAccessInvite, requestAdminPasswordReset, setAdminUserStatus, type CreateAdminUserInput } from "@/lib/adminGovernance";

const PAGE_SIZE = 10;

type ActionState = { key: string | null; error: string | null; notice: string | null };

function isAdministrator(profile: PerfilFuncional) {
  const role = (profile.perfil ?? "").trim().toLowerCase();
  return profile.status === "ativo" && (role === "administrador" || role === "admin");
}

function profileLabel(value: string | null) {
  if (value === "administrador" || value === "admin") return "Administrador";
  if (value === "supervisor") return "Supervisor";
  if (value === "guarda") return "Guarda Municipal";
  return value || "Não informado";
}

function statusLabel(value: string | null) {
  if (value === "ativo") return "Ativo";
  if (value === "inativo") return "Inativo";
  if (value === "bloqueado") return "Bloqueado";
  if (value === "primeiro_acesso") return "Primeiro acesso";
  return value || "Não informado";
}

function formatDate(value: string | null) {
  if (!value) return "Nunca registrado";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Não informado";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(date);
}

function displayName(user: AdminUserListItem | AdminUserDetail) {
  return user.apelido?.trim() || user.nome_completo?.trim() || "Usuário sem nome";
}

function errorMessage(error: unknown) {
  if (error instanceof AdminUsersError || error instanceof AdminGovernanceError) return error.message;
  return "Não foi possível concluir esta operação. Tente novamente.";
}

function UserCard({ user, onOpen }: { user: AdminUserListItem; onOpen: (id: string) => void }) {
  return <article className="admin-user-card">
    <div className="admin-user-card-avatar" aria-hidden="true"><UserRound size={19} /></div>
    <div className="admin-user-card-main"><strong>{displayName(user)}</strong><span>{user.apelido?.trim() && user.nome_completo?.trim() ? user.nome_completo : "Identidade funcional"}</span><small>{user.matricula ? `Matrícula ${user.matricula}` : "Matrícula não informada"}</small></div>
    <div className="admin-user-card-meta"><span className={`admin-status-pill is-${user.status ?? "unknown"}`}>{statusLabel(user.status)}</span><span>{profileLabel(user.perfil)}</span></div>
    <button className="admin-user-view-button" type="button" onClick={() => onOpen(user.id)} aria-label={`Ver detalhes de ${displayName(user)}`}><Eye size={17} /><span>Ver</span></button>
  </article>;
}

function CreateUserPanel({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState<CreateAdminUserInput>({ nome_completo: "", cpf: "", email: "", matricula: "", telefone: "", perfil: "guarda" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const setField = (field: keyof CreateAdminUserInput, value: string) => { setError(null); setForm((current) => ({ ...current, [field]: value })); };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setError(null); setNotice(null);
    try {
      await createAdminUser(form);
      setNotice("Cadastro criado. O convite deve ser enviado pelo fluxo server-side.");
      setForm({ nome_completo: "", cpf: "", email: "", matricula: "", telefone: "", perfil: "guarda" });
      onCreated();
    } catch (cause) { setError(errorMessage(cause)); } finally { setSaving(false); }
  }
  return <div className="admin-detail-backdrop" role="presentation" onPointerDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <section className="admin-detail-panel admin-create-panel" role="dialog" aria-modal="true" aria-labelledby="admin-create-title">
      <div className="admin-detail-heading"><div><p className="dashboard-eyebrow">ALTA CONTROLADA</p><h2 id="admin-create-title">Novo usuário</h2></div><button type="button" className="admin-close-button" onClick={onClose} disabled={saving} aria-label="Fechar cadastro"><X size={18} /></button></div>
      <p className="admin-form-intro">O cadastro cria apenas a conta funcional permitida pelo contrato. Credenciais e senha não são exibidas nesta tela.</p>
      <form className="admin-edit-form" onSubmit={submit}>
        <label>Nome completo<input value={form.nome_completo} onChange={(event) => setField("nome_completo", event.target.value)} maxLength={160} required /></label>
        <label>CPF<input value={form.cpf} onChange={(event) => setField("cpf", event.target.value)} inputMode="numeric" maxLength={14} required /></label>
        <label>E-mail para convite<input value={form.email} onChange={(event) => setField("email", event.target.value)} type="email" maxLength={160} autoComplete="email" required /></label>
        <div className="admin-form-two-columns"><label>Matrícula<input value={form.matricula ?? ""} onChange={(event) => setField("matricula", event.target.value)} maxLength={40} /></label><label>Telefone<input value={form.telefone ?? ""} onChange={(event) => setField("telefone", event.target.value)} maxLength={30} inputMode="tel" /></label></div>
        <label>Perfil inicial<select value={form.perfil} onChange={(event) => { setError(null); setForm((current) => ({ ...current, perfil: event.target.value as CreateAdminUserInput["perfil"] })); }}><option value="guarda">Guarda Municipal</option><option value="supervisor">Supervisor</option><option value="administrador">Administrador</option></select></label>
        {error && <div className="admin-inline-error" role="alert"><AlertCircle size={15} /><span>{error}</span></div>}
        {notice && <p className="admin-success-note" role="status"><CheckCircle2 size={14} /> {notice}</p>}
        <p className="admin-edit-hint"><LockKeyhole size={13} /> A operação é validada e auditada no servidor. Se a ação ainda não estiver habilitada no ambiente, nenhum cadastro será criado.</p>
        <div className="admin-edit-actions"><button type="button" className="admin-secondary-button" onClick={onClose} disabled={saving}>Cancelar</button><button type="submit" className="admin-primary-button" disabled={saving}>{saving ? <LoaderCircle className="spin" size={15} /> : <UserPlus size={15} />} {saving ? "Criando…" : "Criar usuário"}</button></div>
      </form>
    </section>
  </div>;
}

function DetailPanel({ detail, onClose, onSaved, onReload }: { detail: AdminUserDetail; onClose: () => void; onSaved: (user: AdminUserListItem) => void; onReload: () => void }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ nome_completo: detail.nome_completo ?? "", apelido: detail.apelido ?? "", matricula: detail.matricula ?? "", telefone: "" });
  const [action, setAction] = useState<ActionState>({ key: null, error: null, notice: null });
  function changeField(field: keyof typeof form, value: string) { setAction((current) => ({ ...current, error: null })); setForm((current) => ({ ...current, [field]: value })); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (saving) return; setSaving(true); setAction({ key: "save", error: null, notice: null });
    try { const result = await updateAdminUser({ id: detail.id, expected_atualizado_em: detail.atualizado_em, nome_completo: form.nome_completo, apelido: form.apelido, matricula: form.matricula, ...(form.telefone.trim() ? { telefone: form.telefone } : {}) }); onSaved(result.data); setEditing(false); setAction({ key: null, error: null, notice: "Alterações salvas com segurança." }); }
    catch (cause) { setAction({ key: null, error: errorMessage(cause), notice: null }); } finally { setSaving(false); }
  }
  async function execute(key: string, confirmText: string, operation: () => Promise<unknown>, success: string) {
    if (action.key) return;
    if (!window.confirm(confirmText)) return;
    setAction({ key, error: null, notice: null });
    try { await operation(); setAction({ key: null, error: null, notice: success }); onReload(); }
    catch (cause) { setAction({ key: null, error: errorMessage(cause), notice: null }); }
  }
  const active = detail.status === "ativo";
  return <div className="admin-detail-backdrop" role="presentation" onPointerDown={(event) => { if (event.target === event.currentTarget && !action.key) onClose(); }}>
    <section className="admin-detail-panel" role="dialog" aria-modal="true" aria-labelledby="admin-detail-title">
      <div className="admin-detail-heading"><div><p className="dashboard-eyebrow">{editing ? "EDIÇÃO CONTROLADA" : "DETALHE MÍNIMO"}</p><h2 id="admin-detail-title">Dados do usuário</h2></div><button type="button" className="admin-close-button" onClick={onClose} disabled={Boolean(action.key)} aria-label="Fechar detalhes"><X size={18} /></button></div>
      <div className="admin-detail-identity"><span className="admin-user-card-avatar"><UserRound size={22} /></span><div><strong>{displayName(detail)}</strong><small>{profileLabel(detail.perfil)} · {statusLabel(detail.status)}</small></div></div>
      {editing ? <form className="admin-edit-form" onSubmit={save}>
        <label>Nome completo<input value={form.nome_completo} onChange={(event) => changeField("nome_completo", event.target.value)} maxLength={160} required /></label><label>Apelido<input value={form.apelido} onChange={(event) => changeField("apelido", event.target.value)} maxLength={80} /></label><label>Matrícula<input value={form.matricula} onChange={(event) => changeField("matricula", event.target.value)} maxLength={40} /></label><label>Telefone<input value={form.telefone} onChange={(event) => changeField("telefone", event.target.value)} maxLength={30} placeholder="Deixe vazio para manter o atual" inputMode="tel" /></label>
        <p className="admin-edit-hint">E-mail, perfil, situação e CPF não podem ser alterados nesta ação.</p><div className="admin-edit-actions"><button type="button" className="admin-secondary-button" onClick={() => setEditing(false)} disabled={saving}>Cancelar</button><button type="submit" className="admin-primary-button" disabled={saving}>{saving ? <LoaderCircle className="spin" size={15} /> : <Save size={15} />} {saving ? "Salvando…" : "Salvar alterações"}</button></div>
      </form> : <>
        <dl className="admin-detail-list"><div><dt>Nome completo</dt><dd>{detail.nome_completo || "Não informado"}</dd></div><div><dt>Apelido</dt><dd>{detail.apelido || "Não informado"}</dd></div><div><dt>Matrícula</dt><dd>{detail.matricula || "Não informada"}</dd></div><div><dt>E-mail</dt><dd>{detail.email || "Não informado"}</dd></div><div><dt>Telefone</dt><dd>{detail.telefone || "Não informado"}</dd></div><div><dt>Último acesso</dt><dd>{formatDate(detail.ultimo_login)}</dd></div></dl>
        <div className="admin-detail-actions"><button type="button" className="admin-primary-button" onClick={() => setEditing(true)}><Pencil size={15} /> Editar dados</button><button type="button" className={`admin-secondary-button ${active ? "is-danger" : "is-positive"}`} onClick={() => void execute("status", `Confirma ${active ? "a desativação" : "a ativação"} de ${displayName(detail)}?`, () => setAdminUserStatus(detail.id, active ? "inativo" : "ativo", detail.atualizado_em), `Solicitação de status enviada. Status esperado: ${active ? "inativo" : "ativo"}.`)} disabled={Boolean(action.key)}><Power size={15} /> {active ? "Desativar" : "Ativar"}</button></div>
        <div className="admin-detail-actions admin-detail-actions-secondary"><button type="button" className="admin-secondary-button" onClick={() => void execute("invite", "Enviar novamente o convite de primeiro acesso para este usuário?", () => requestAdminAccessInvite(detail.id), "Convite solicitado ao servidor.")} disabled={Boolean(action.key) || detail.status !== "primeiro_acesso"}><Mail size={15} /> Reenviar convite</button><button type="button" className="admin-secondary-button" onClick={() => void execute("reset", "Solicitar redefinição de acesso para este usuário? O envio será auditado.", () => requestAdminPasswordReset(detail.id), "Redefinição solicitada ao servidor.")} disabled={Boolean(action.key) || detail.status === "inativo"}><KeyRound size={15} /> Redefinir acesso</button></div>
      </>}
      {action.key && <p className="admin-inline-progress" role="status"><LoaderCircle className="spin" size={14} /> Processando operação administrativa…</p>}
      {action.error && <div className="admin-inline-error" role="alert"><AlertCircle size={15} /><span>{action.error}</span></div>}
      {action.notice && <p className="admin-success-note" role="status"><CheckCircle2 size={14} /> {action.notice}</p>}
      <p className="admin-privacy-note"><LockKeyhole size={14} aria-hidden="true" /> CPF, credenciais, tokens e identificadores de autenticação não são exibidos. Redefinição não revela senha no navegador.</p>
    </section>
  </div>;
}

export default function AdminUsers({ profile }: { profile: PerfilFuncional }) {
  const [searchInput, setSearchInput] = useState(""); const [search, setSearch] = useState(""); const [perfilFilter, setPerfilFilter] = useState(""); const [statusFilter, setStatusFilter] = useState(""); const [users, setUsers] = useState<AdminUserListItem[]>([]); const [total, setTotal] = useState(0); const [offset, setOffset] = useState(0); const [loading, setLoading] = useState(false); const [error, setError] = useState<unknown>(null); const [detail, setDetail] = useState<AdminUserDetail | null>(null); const [detailLoading, setDetailLoading] = useState(false); const [detailError, setDetailError] = useState<string | null>(null); const [reloadKey, setReloadKey] = useState(0); const [creating, setCreating] = useState(false); const listRequestRef = useRef(0); const detailRequestRef = useRef(0);
  const loadUsers = useCallback(async () => { const requestId = ++listRequestRef.current; setLoading(true); setError(null); try { const result = await listAdminUsers({ search, perfil: perfilFilter, status: statusFilter, limit: PAGE_SIZE, offset }); if (requestId !== listRequestRef.current) return; setUsers(result.data); setTotal(result.count); } catch (cause) { if (requestId === listRequestRef.current) setError(cause); } finally { if (requestId === listRequestRef.current) setLoading(false); } }, [offset, perfilFilter, reloadKey, search, statusFilter]);
  useEffect(() => { if (isAdministrator(profile)) void loadUsers(); return () => { listRequestRef.current += 1; }; }, [loadUsers, profile]);
  function submitSearch(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setOffset(0); setSearch(searchInput.trim()); }
  function changeFilter(setter: (value: string) => void, value: string) { setOffset(0); setter(value); }
  async function openDetail(id: string) { const requestId = ++detailRequestRef.current; setDetail(null); setDetailError(null); setDetailLoading(true); try { const result = await getAdminUser(id); if (requestId === detailRequestRef.current) setDetail(result.data); } catch (cause) { if (requestId === detailRequestRef.current) setDetailError(errorMessage(cause)); } finally { if (requestId === detailRequestRef.current) setDetailLoading(false); } }
  function handleSaved(user: AdminUserListItem) { setUsers((current) => current.map((item) => item.id === user.id ? { ...item, ...user } : item)); setDetail((current) => current ? { ...current, ...user } : current); }
  function reload() { setReloadKey((key) => key + 1); }
  if (!isAdministrator(profile)) return <main className="admin-users-page"><div className="admin-access-denied"><span><LockKeyhole size={26} /></span><p className="dashboard-eyebrow">ÁREA RESTRITA</p><h1>Acesso não autorizado</h1><p>Somente Administradores ativos podem consultar a Gestão de Usuários.</p><a href="#/inicio">Voltar ao início</a></div></main>;
  const pageNumber = Math.floor(offset / PAGE_SIZE) + 1; const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return <main className="admin-users-page"><div className="admin-users-container">
    <header className="admin-users-header"><div><p className="dashboard-eyebrow">CONTROLE ADMINISTRATIVO · FASE 3</p><h1>Pessoas e acessos</h1><p>Consulte perfis funcionais e execute somente ações administrativas confirmadas pelo servidor.</p></div><div className="admin-header-actions"><span className="admin-header-badge"><ShieldCheck size={16} /> Administrador</span><button type="button" className="admin-primary-button" onClick={() => setCreating(true)}><UserPlus size={15} /> Novo usuário</button></div></header>
    <div className="admin-admin-note" role="note"><LockKeyhole size={15} /><span><strong>Operações protegidas</strong> Criação, status, convite e redefinição dependem da whitelist e da auditoria server-side. A interface não gera, armazena ou exibe senhas.</span></div>
    <section className="admin-users-toolbar" aria-label="Filtros de usuários"><form className="admin-search-form" onSubmit={submitSearch}><label htmlFor="admin-user-search">Buscar usuário</label><div><input id="admin-user-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Nome, apelido ou matrícula" autoComplete="off" /><button type="submit">Buscar</button></div></form><div className="admin-filter-grid"><label>Perfil<select value={perfilFilter} onChange={(event) => changeFilter(setPerfilFilter, event.target.value)}><option value="">Todos os perfis</option><option value="guarda">Guarda Municipal</option><option value="supervisor">Supervisor</option><option value="administrador">Administrador</option></select></label><label>Status<select value={statusFilter} onChange={(event) => changeFilter(setStatusFilter, event.target.value)}><option value="">Todos os status</option><option value="ativo">Ativo</option><option value="inativo">Inativo</option><option value="bloqueado">Bloqueado</option><option value="primeiro_acesso">Primeiro acesso</option></select></label></div></section>
    {detailError && <div className="admin-inline-error" role="alert"><AlertCircle size={16} /><span>{detailError}</span></div>}
    {error && users.length === 0 ? <div className="admin-state admin-state-error" role="alert"><AlertCircle size={24} /><strong>{errorMessage(error)}</strong><button type="button" onClick={reload}><RefreshCw size={15} /> Tentar novamente</button></div> : loading && users.length === 0 ? <div className="admin-state" role="status" aria-live="polite"><LoaderCircle className="spin" size={25} /><span>Carregando usuários com segurança…</span></div> : users.length === 0 ? <div className="admin-state"><UserRound size={28} /><strong>Nenhum usuário encontrado</strong><span>Ajuste a busca ou os filtros para consultar outros registros.</span></div> : <>
      {error && <div className="admin-inline-error" role="alert"><AlertCircle size={16} /><span>{errorMessage(error)}</span><button type="button" onClick={reload}>Tentar novamente</button></div>}
      <div className="admin-results-heading"><span>{loading ? "Atualizando consulta…" : `${total} ${total === 1 ? "usuário encontrado" : "usuários encontrados"}`}</span><button type="button" onClick={reload} aria-label="Atualizar lista" disabled={loading}><RefreshCw className={loading ? "spin" : undefined} size={15} /></button></div><div className="admin-user-list">{users.map((user) => <UserCard key={user.id} user={user} onOpen={openDetail} />)}</div><nav className="admin-pagination" aria-label="Paginação de usuários"><button type="button" onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))} disabled={offset === 0 || loading}><ChevronLeft size={16} /> Anterior</button><span>Página {pageNumber} de {pageCount}</span><button type="button" onClick={() => setOffset(offset + PAGE_SIZE)} disabled={offset + PAGE_SIZE >= total || loading}>Próxima <ChevronRight size={16} /></button></nav>
    </>}
    <p className="admin-users-footnote"><LockKeyhole size={14} /> CPF, tokens, hashes e payloads internos permanecem fora da interface. Toda mutação deve ser confirmada pelo backend e gerar auditoria.</p>
  </div>{detailLoading && <div className="admin-detail-loading" role="status"><LoaderCircle className="spin" size={20} /> Carregando detalhes…</div>}{detail && <DetailPanel detail={detail} onClose={() => setDetail(null)} onSaved={handleSaved} onReload={reload} />}{creating && <CreateUserPanel onClose={() => setCreating(false)} onCreated={reload} />}</main>;
}
