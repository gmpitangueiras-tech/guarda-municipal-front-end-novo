import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BarChart3,
  CarFront,
  Check,
  ClipboardList,
  Copy,
  FilePlus2,
  House,
  KeyRound,
  LogOut,
  Mail,
  Megaphone,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Search,
  Save,
  Shield,
  UserRound,
  UserCog,
  Network,
  X,
} from "lucide-react";
import { updateMyProfile, type PerfilFuncional } from "@/lib/auth";
import { isManagementRole } from "@/lib/dashboard";
import { isActiveRetificationRequester } from "@/lib/occurrenceRetificationsJourney";
import ProfileAvatar from "@/components/ProfileAvatar";

type Sheet = "create" | "more" | "profile" | null;
type ContactField = "email" | "telefone";
type ActivePage = "inicio" | "ocorrencias" | "retificacoes" | "fila-retificacoes" | "abordagens" | "consulta" | "mural" | "relatorios" | "usuarios" | "governanca";

function show(value: string | null | undefined) {
  return value?.trim() || "Não informado";
}

function roleLabel(value: string | null) {
  const normalized = (value ?? "").trim().toLowerCase();
  if (normalized === "supervisor") return "Supervisor";
  if (normalized === "admin" || normalized === "administrador") return "Administrador";
  if (normalized === "guarda") return "Guarda Municipal";
  return show(value);
}

function isAdministrator(profile: PerfilFuncional) {
  const role = (profile.perfil ?? "").trim().toLowerCase();
  return role === "administrador" || role === "admin";
}

function maskEmail(value: string | null) {
  const email = value?.trim();
  if (!email) return "Não informado";
  const [local, domain] = email.split("@");
  if (!domain || local.length < 3) return "••••••••";
  return `${local.slice(0, 2)}${"•".repeat(Math.min(5, Math.max(3, local.length - 2)))}@${domain}`;
}

function maskPhone(value: string | null) {
  if (!value) return "Não informado";
  const digits = value.replace(/\D/g, "");
  if (digits.length < 4) return "••••••••";
  return `•••• •••• ${digits.slice(-4)}`;
}

export default function DashboardBottomNav({
  profile,
  activePage,
  unreadMuralCount,
  onSignOut,
  onOpenNotifications,
  onProfileUpdated,
}: {
  profile: PerfilFuncional;
  activePage: ActivePage;
  unreadMuralCount: number | null;
  onSignOut: () => Promise<void>;
  onOpenNotifications: () => void;
  onProfileUpdated: (profile: PerfilFuncional) => void;
}) {
  const [sheet, setSheet] = useState<Sheet>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ apelido: profile.apelido ?? "", telefone: profile.telefone ?? "" });
  const [revealed, setRevealed] = useState<Record<ContactField, boolean>>({ email: false, telefone: false });
  const [saving, setSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState<ContactField | null>(null);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const dialogRef = useRef<HTMLElement | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const createTriggerRef = useRef<HTMLButtonElement | null>(null);
  const profileTriggerRef = useRef<HTMLButtonElement | null>(null);
  const editTriggerRef = useRef<HTMLButtonElement | null>(null);
  const aliasInputRef = useRef<HTMLInputElement | null>(null);
  const noticeRef = useRef<HTMLParagraphElement | null>(null);
  const errorRef = useRef<HTMLParagraphElement | null>(null);
  const saveLockRef = useRef(false);
  const editFocusRef = useRef<"input" | "edit" | null>(null);
  const focusReturnRef = useRef<"menu" | "create" | "profile" | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const isDirty = editing && (
    draft.apelido !== (profile.apelido ?? "") ||
    draft.telefone !== (profile.telefone ?? "")
  );
  const normalizedApelido = draft.apelido.trim();
  const preferredName = profile.apelido?.trim() || profile.nome_completo;
  const apelidoError = normalizedApelido.length > 0 && normalizedApelido.length < 2
    ? "O nome de guerra precisa ter pelo menos 2 caracteres."
    : null;
  const telefoneError = draft.telefone.trim().length > 30
    ? "O telefone pode ter no máximo 30 caracteres."
    : null;

  useEffect(() => {
    if (!sheet) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [sheet]);

  useEffect(() => {
    let frame = 0;
    if (sheet) {
      const target = focusReturnRef.current;
      focusReturnRef.current = null;
      frame = window.requestAnimationFrame(() => {
        if (target === "profile") profileTriggerRef.current?.focus();
        else dialogRef.current?.querySelector<HTMLElement>("#dashboard-menu-title")?.focus();
      });
    } else {
      const target = focusReturnRef.current;
      focusReturnRef.current = null;
      if (target) {
        frame = window.requestAnimationFrame(() => {
          const trigger = target === "create"
            ? createTriggerRef.current
            : target === "profile"
              ? profileTriggerRef.current
            : menuTriggerRef.current;
          trigger?.focus();
        });
      }
    }
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [sheet]);

  useEffect(() => {
    if (!profileError) return;
    const frame = window.requestAnimationFrame(() => errorRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [profileError]);

  useEffect(() => {
    const target = editFocusRef.current;
    if (!target) return;
    editFocusRef.current = null;
    const frame = window.requestAnimationFrame(() => {
      if (target === "input") aliasInputRef.current?.focus();
      else editTriggerRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [editing]);

  useEffect(() => {
    if (!profileNotice) return;
    const frame = window.requestAnimationFrame(() => noticeRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [profileNotice]);

  useEffect(() => () => {
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
  }, []);

  useEffect(() => {
    const closeOnNavigation = () => {
      if (!confirmDiscardIfNeeded()) return;
      setEditing(false);
      focusReturnRef.current = null;
      setSheet(null);
    };
    window.addEventListener("hashchange", closeOnNavigation);
    return () => window.removeEventListener("hashchange", closeOnNavigation);
  }, [editing, draft.apelido, draft.telefone, profile.apelido, profile.telefone, saving]);

  useEffect(() => {
    if (!editing) {
      setDraft({ apelido: profile.apelido ?? "", telefone: profile.telefone ?? "" });
    }
  }, [editing, profile]);

  function openNotifications() {
    focusReturnRef.current = null;
    setSheet(null);
    onOpenNotifications();
  }

  function hasUnsavedChanges() {
    return editing && (
      draft.apelido !== (profile.apelido ?? "") ||
      draft.telefone !== (profile.telefone ?? "")
    );
  }

  function confirmDiscardIfNeeded() {
    if (saving || saveLockRef.current) return false;
    if (!hasUnsavedChanges()) return true;
    return window.confirm("Descartar as alterações não salvas de nome de guerra e telefone?");
  }

  function returnToMore() {
    if (!confirmDiscardIfNeeded()) return;
    setProfileError(null);
    setEditing(false);
    focusReturnRef.current = "profile";
    setSheet("more");
  }

  function dismissSheet() {
    if (sheet === "profile") {
      returnToMore();
      return;
    }
    if (!confirmDiscardIfNeeded()) return;
    setProfileError(null);
    setEditing(false);
    focusReturnRef.current = sheet === "create" ? "create" : "menu";
    setSheet(null);
  }

  function handleDialogKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      dismissSheet();
      return;
    }
    if (event.key !== "Tab") return;

    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )).filter((element) => !element.closest("[hidden], [aria-hidden='true']"));
    if (!focusable.length) {
      event.preventDefault();
      dialog.querySelector<HTMLElement>("#dashboard-menu-title")?.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const activeElement = document.activeElement as HTMLElement | null;
    const activeIsTabbable = activeElement ? focusable.includes(activeElement) : false;
    if (event.shiftKey && (activeElement === first || !dialog.contains(activeElement) || !activeIsTabbable)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (activeElement === last || !dialog.contains(activeElement))) {
      event.preventDefault();
      first.focus();
    }
  }

  function exit() {
    if (!confirmDiscardIfNeeded()) return;
    focusReturnRef.current = null;
    setSheet(null);
    void onSignOut();
  }

  function startEditing() {
    setProfileError(null);
    setProfileNotice(null);
    setCopyNotice(null);
    setDraft({ apelido: profile.apelido ?? "", telefone: profile.telefone ?? "" });
    editFocusRef.current = "input";
    setEditing(true);
  }

  function cancelEditing() {
    setProfileError(null);
    editFocusRef.current = "edit";
    setEditing(false);
  }

  function updateDraft(field: "apelido" | "telefone", value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setProfileError(null);
    setProfileNotice(null);
  }

  async function saveProfile() {
    if (saveLockRef.current || !isOnline || !isDirty || apelidoError || telefoneError) return;
    saveLockRef.current = true;
    setProfileError(null);
    setProfileNotice(null);
    setSaving(true);
    try {
      const result = await updateMyProfile(draft);
      if (!result.success) {
        setProfileError(result.error);
        return;
      }
      onProfileUpdated(result.profile);
      setEditing(false);
      setProfileNotice("Perfil atualizado com sucesso.");
    } catch {
      setProfileError("Não foi possível salvar seu perfil. Confira a conexão e tente novamente.");
    } finally {
      saveLockRef.current = false;
      setSaving(false);
    }
  }

  async function copyContact(field: ContactField, value: string | null) {
    if (!value?.trim()) return;
    try {
      await navigator.clipboard.writeText(value.trim());
      setProfileError(null);
      setCopied(field);
      setCopyNotice(`${field === "email" ? "E-mail" : "Telefone"} copiado.`);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied((current) => current === field ? null : current), 1600);
    } catch {
      setCopyNotice(null);
      setProfileError("Não foi possível copiar este contato. Toque e segure para selecionar.");
    }
  }

  return (
    <>
      <nav className="dashboard-bottom-nav" aria-label="Navegação principal">
        <a className={`dashboard-nav-item${activePage === "inicio" ? " is-current" : ""}`} href="#/inicio" aria-current={activePage === "inicio" ? "page" : undefined}>
          <House size={19} aria-hidden="true" />
          <span>Início</span>
        </a>
        <a className={`dashboard-nav-item${activePage === "ocorrencias" ? " is-current" : ""}`} href="#/ocorrencias" aria-current={activePage === "ocorrencias" ? "page" : undefined}>
          <ClipboardList size={19} aria-hidden="true" />
          <span>Ocorrências</span>
        </a>
        <button ref={createTriggerRef} className="dashboard-nav-create" type="button" onClick={() => setSheet("create")} aria-haspopup="dialog" aria-expanded={sheet === "create"} aria-label="Novo registro: boletim, abordagem de pessoa ou abordagem de veículo">
          <span className="dashboard-nav-create-icon"><Plus size={21} aria-hidden="true" /></span>
          <span>Novo registro</span>
        </button>
        <a className={`dashboard-nav-item${activePage === "abordagens" ? " is-current" : ""}`} href="#/abordagens" aria-current={activePage === "abordagens" ? "page" : undefined}>
          <Shield size={19} aria-hidden="true" />
          <span>Abordagens</span>
        </a>
        <button ref={menuTriggerRef} className={`dashboard-nav-item ${activePage === "relatorios" || sheet === "more" || sheet === "profile" ? "is-current" : ""}`} type="button" onClick={() => setSheet("more")} aria-haspopup="dialog" aria-expanded={sheet === "more" || sheet === "profile"}>
          <MoreHorizontal size={20} aria-hidden="true" />
          <span>Mais</span>
        </button>
      </nav>

      {sheet && (
        <div className="dashboard-menu-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) dismissSheet(); }}>
          <section
            ref={dialogRef}
            className={`dashboard-menu-sheet ${sheet === "profile" ? "dashboard-profile-sheet" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="dashboard-menu-title"
            aria-describedby="dashboard-menu-description"
            aria-busy={saving || undefined}
            tabIndex={-1}
            onKeyDown={handleDialogKeyDown}
          >
            <span className="dashboard-menu-handle" aria-hidden="true" />
            <div className="dashboard-menu-heading">
              {sheet === "profile" ? (
                <button className="dashboard-menu-back" type="button" onClick={returnToMore} disabled={saving} aria-label="Voltar para Mais"><ArrowLeft size={18} aria-hidden="true" /></button>
              ) : <span className="dashboard-menu-heading-spacer" />}
              <div>
                <p className="dashboard-eyebrow">{sheet === "create" ? "ACESSO RÁPIDO" : sheet === "profile" ? "CONTA FUNCIONAL" : "MAIS OPÇÕES"}</p>
                <h2 id="dashboard-menu-title" tabIndex={-1}>{sheet === "create" ? "Novo registro" : sheet === "profile" ? "Meu perfil" : "Mais"}</h2>
              </div>
              <button className="dashboard-menu-close" type="button" onClick={dismissSheet} disabled={saving} aria-label={sheet === "profile" ? "Fechar perfil e voltar para Mais" : "Fechar menu"}><X size={18} aria-hidden="true" /></button>
            </div>
            <p id="dashboard-menu-description" className="sr-only">
              {sheet === "profile"
                ? "Consulte sua identificação funcional, contatos e opções de segurança. Apenas apelido e telefone podem ser editados."
                : sheet === "create" ? "Atalhos para iniciar um novo registro." : "Mais opções de navegação e acesso à sua conta."}
            </p>

            {sheet === "create" && (
              <>
                <div className="dashboard-record-support-note" role="note"><span><Shield size={18} aria-hidden="true" /></span><span><strong>GM de apoio obrigatório</strong><small>Indique outro GM ativo. O sistema bloqueia abordagens sem esse vínculo e não sincroniza boletins sem equipe.</small></span></div>
                <div className="dashboard-menu-options">
                  <a className="dashboard-menu-option" href="#/ocorrencias/nova"><span className="dashboard-menu-option-icon is-gold"><FilePlus2 size={20} aria-hidden="true" /></span><span><strong>Boletim de ocorrência</strong><small>Registre o BO no novo formulário, com GM responsável e apoio.</small></span><ArrowRight size={17} aria-hidden="true" /></a>
                  <a className="dashboard-menu-option" href="#/abordagens/nova?tipo=pessoas"><span className="dashboard-menu-option-icon"><UserRound size={20} aria-hidden="true" /></span><span><strong>Abordagem de pessoa</strong><small>Registrar uma nova abordagem de pessoa.</small></span><ArrowRight size={17} aria-hidden="true" /></a>
                  <a className="dashboard-menu-option" href="#/abordagens/nova?tipo=veiculos"><span className="dashboard-menu-option-icon"><CarFront size={20} aria-hidden="true" /></span><span><strong>Abordagem de veículo</strong><small>Registrar uma nova abordagem de veículo.</small></span><ArrowRight size={17} aria-hidden="true" /></a>
                </div>
              </>
            )}

            {sheet === "more" && (
              <div className="dashboard-menu-options">
                <button ref={profileTriggerRef} className="dashboard-menu-option" type="button" onClick={() => { focusReturnRef.current = null; setProfileError(null); setProfileNotice(null); setCopyNotice(null); setSheet("profile"); }} aria-haspopup="dialog"><span className="dashboard-menu-option-icon"><UserRound size={20} aria-hidden="true" /></span><span><strong>Meu perfil</strong><small>Ver e atualizar seus dados</small></span><ArrowRight size={17} aria-hidden="true" /></button>
                <a className={`dashboard-menu-option${activePage === "consulta" ? " is-selected" : ""}`} href="#/consulta" onClick={() => setSheet(null)}><span className="dashboard-menu-option-icon"><Search size={20} aria-hidden="true" /></span><span><strong>Consulta operacional</strong><small>Localizar ocorrências e abordagens anteriores</small></span><ArrowRight size={17} aria-hidden="true" /></a>
                {isActiveRetificationRequester(profile) && <a className={`dashboard-menu-option${activePage === "retificacoes" ? " is-selected" : ""}`} href="#/retificacoes" onClick={() => setSheet(null)} aria-current={activePage === "retificacoes" ? "page" : undefined}><span className="dashboard-menu-option-icon"><ClipboardList size={20} aria-hidden="true" /></span><span><strong>Minhas retificações</strong><small>Acompanhar pedidos de correção dos BOs</small></span><ArrowRight size={17} aria-hidden="true" /></a>}
                {profile.status === "ativo" && isManagementRole(profile.perfil) && <a className={`dashboard-menu-option${activePage === "fila-retificacoes" ? " is-selected" : ""}`} href="#/retificacoes/fila" onClick={() => setSheet(null)} aria-current={activePage === "fila-retificacoes" ? "page" : undefined}><span className="dashboard-menu-option-icon"><ClipboardList size={20} aria-hidden="true" /></span><span><strong>Fila de retificações</strong><small>Analisar e decidir pedidos pendentes</small></span><ArrowRight size={17} aria-hidden="true" /></a>}
                <a className={`dashboard-menu-option${activePage === "mural" ? " is-selected" : ""}`} href="#/mural" onClick={() => setSheet(null)}><span className="dashboard-menu-option-icon"><Megaphone size={20} aria-hidden="true" /></span><span><strong>Mural de avisos</strong><small>Comunicados, alertas e informações internas</small></span>{unreadMuralCount !== null && unreadMuralCount > 0 ? <span className="dashboard-menu-unread-count" aria-label={`${unreadMuralCount} avisos não lidos`}>{unreadMuralCount > 99 ? "99+" : unreadMuralCount}</span> : null}<ArrowRight size={17} aria-hidden="true" /></a>
                <a className={`dashboard-menu-option${activePage === "relatorios" ? " is-selected" : ""}`} href="#/relatorios" aria-current={activePage === "relatorios" ? "page" : undefined} onClick={() => setSheet(null)}><span className="dashboard-menu-option-icon"><BarChart3 size={20} aria-hidden="true" /></span><span><strong>Relatórios gerenciais</strong><small>Indicadores agregados do período</small></span><ArrowRight size={17} aria-hidden="true" /></a>
                {isAdministrator(profile) && <a className={`dashboard-menu-option${activePage === "governanca" ? " is-selected" : ""}`} href="#/governanca" aria-current={activePage === "governanca" ? "page" : undefined} onClick={() => setSheet(null)}><span className="dashboard-menu-option-icon"><Network size={20} aria-hidden="true" /></span><span><strong>Governança administrativa</strong><small>Visão geral, saúde e segurança do sistema</small></span><ArrowRight size={17} aria-hidden="true" /></a>}
                {isAdministrator(profile) && <a className={`dashboard-menu-option${activePage === "usuarios" ? " is-selected" : ""}`} href="#/usuarios" aria-current={activePage === "usuarios" ? "page" : undefined} onClick={() => setSheet(null)}><span className="dashboard-menu-option-icon"><UserCog size={20} aria-hidden="true" /></span><span><strong>Gestão de usuários</strong><small>Consultar perfis e situação de acesso</small></span><ArrowRight size={17} aria-hidden="true" /></a>}
                <button className="dashboard-menu-option" type="button" onClick={openNotifications}><span className="dashboard-menu-option-icon"><Bell size={20} aria-hidden="true" /></span><span><strong>Notificações</strong><small>Abrir seus avisos recentes</small></span><ArrowRight size={17} aria-hidden="true" /></button>
                <button className="dashboard-menu-option is-danger" type="button" onClick={exit}><span className="dashboard-menu-option-icon is-danger"><LogOut size={20} aria-hidden="true" /></span><span><strong>Sair do sistema</strong><small>Encerrar sua sessão neste aparelho</small></span><ArrowRight size={17} aria-hidden="true" /></button>
              </div>
            )}

            {sheet === "profile" && (
              <div className="dashboard-profile-sheet-content">
                <div className="profile-summary-card">
                  <div className={`profile-avatar-wrap ${isOnline ? "is-online" : "is-offline"}`}>
                    <ProfileAvatar photoUrl={profile.foto_url} name={preferredName ?? ""} size="large" />
                    <i className="profile-presence-dot" aria-hidden="true" />
                  </div>
                  <div className="profile-summary-copy">
                    <p className="profile-connection-label"><span className={`profile-connection-dot ${isOnline ? "is-online" : "is-offline"}`} aria-hidden="true" />Conexão deste aparelho: <strong>{isOnline ? "online" : "offline"}</strong></p>
                    <h3>{show(preferredName)}</h3>
                    <p>{roleLabel(profile.perfil)}{profile.matricula ? ` · Matrícula ${profile.matricula}` : ""}</p>
                  </div>
                  {!editing && <button ref={editTriggerRef} className="profile-edit-button" type="button" onClick={startEditing}><Pencil size={15} aria-hidden="true" /> Editar dados</button>}
                </div>

                {profileNotice && <p ref={noticeRef} className="profile-feedback is-success" role="status" tabIndex={-1}><Check size={15} aria-hidden="true" />{profileNotice}</p>}
                {copyNotice && <p className="profile-feedback is-success profile-copy-feedback" role="status" aria-live="polite">{copyNotice}</p>}
                {profileError && <p ref={errorRef} className="profile-feedback is-error" role="alert" tabIndex={-1}>{profileError}</p>}

                {editing ? (
                  <form className="profile-edit-form" onSubmit={(event) => { event.preventDefault(); void saveProfile(); }} aria-describedby="profile-edit-description" aria-busy={saving}>
                    <div className="profile-section-heading"><span className="profile-section-icon"><Pencil size={15} aria-hidden="true" /></span><span><strong>Atualizar meus dados</strong><small id="profile-edit-description">Altere somente nome de guerra e telefone. O e-mail permanece somente leitura até a confirmação e a sincronização serem homologadas; para alterá-lo, procure a administração.</small></span></div>
                    {!isOnline && <p className="profile-inline-note" role="status">Sem conexão. Você pode revisar os dados, mas não será possível salvar até reconectar.</p>}
                    {isDirty && <p className="profile-inline-note is-pending" role="status">Há alterações não salvas.</p>}
                    <label className="profile-field">
                      <span>Nome de guerra</span>
                      <input ref={aliasInputRef} value={draft.apelido} onChange={(event) => updateDraft("apelido", event.target.value)} maxLength={80} minLength={2} autoComplete="nickname" aria-invalid={apelidoError ? "true" : undefined} aria-describedby={`profile-alias-help${apelidoError ? " profile-alias-error" : ""}`} placeholder="Ex.: GM Silva" />
                      <small id="profile-alias-help" className="profile-field-hint">Opcional. Se preenchido, use de 2 a 80 caracteres. Deixe vazio para remover.</small>
                      {apelidoError && <small id="profile-alias-error" className="profile-field-error" role="alert">{apelidoError}</small>}
                    </label>
                    <label className="profile-field">
                      <span>E-mail · somente leitura</span>
                      <input type="text" value={maskEmail(profile.email)} readOnly aria-readonly="true" aria-describedby="profile-email-help" />
                      <small id="profile-email-help" className="profile-field-hint">O e-mail não é alterado ao salvar os outros dados.</small>
                    </label>
                    <label className="profile-field">
                      <span>Telefone</span>
                      <input type="tel" value={draft.telefone} onChange={(event) => updateDraft("telefone", event.target.value)} maxLength={30} autoComplete="tel" inputMode="tel" aria-invalid={telefoneError ? "true" : undefined} aria-describedby={`profile-phone-help${telefoneError ? " profile-phone-error" : ""}`} placeholder="(00) 00000-0000" />
                      <small id="profile-phone-help" className="profile-field-hint">Opcional; deixe vazio para remover. A formatação é preservada (até 30 caracteres).</small>
                      {telefoneError && <small id="profile-phone-error" className="profile-field-error" role="alert">{telefoneError}</small>}
                    </label>
                    {saving && <p className="profile-inline-note" role="status" aria-live="polite">Salvando seu perfil…</p>}
                    <div className="profile-edit-actions">
                      <button type="button" className="profile-secondary-button" onClick={cancelEditing} disabled={saving}>Cancelar edição</button>
                      <button type="submit" className="profile-primary-button" disabled={saving || !isOnline || !isDirty || Boolean(apelidoError || telefoneError)}>{saving ? "Salvando…" : <><Save size={15} aria-hidden="true" /> Salvar alterações</>}</button>
                    </div>
                  </form>
                ) : (
                  <>
                    <section className="profile-info-section" aria-labelledby="profile-functional-title">
                      <div className="profile-section-heading"><span className="profile-section-icon"><Shield size={15} aria-hidden="true" /></span><span><strong id="profile-functional-title">Identificação funcional</strong><small>Dados institucionais somente para consulta.</small></span></div>
                      <dl className="profile-info-list"><div><dt>Nome completo</dt><dd>{show(profile.nome_completo)}</dd></div><div><dt>Nome de guerra</dt><dd>{show(profile.apelido)}</dd></div><div><dt>Matrícula</dt><dd>{show(profile.matricula)}</dd></div><div><dt>Perfil</dt><dd>{roleLabel(profile.perfil)}</dd></div><div><dt>Situação</dt><dd><span className={`profile-status ${profile.status === "ativo" ? "is-active" : ""}`}>{profile.status === "ativo" ? "Ativo" : show(profile.status)}</span></dd></div></dl>
                    </section>
                    <section className="profile-info-section" aria-labelledby="profile-contact-title">
                      <div className="profile-section-heading"><span className="profile-section-icon"><Phone size={15} aria-hidden="true" /></span><span><strong id="profile-contact-title">Contato</strong><small>Revele ou copie cada contato quando precisar.</small></span></div>
                      <div className="profile-contact-list">
                        <div className="profile-contact-row">
                          <span className="profile-contact-icon"><Mail size={16} aria-hidden="true" /></span>
                          <span><small>E-mail</small><strong>{revealed.email ? show(profile.email) : maskEmail(profile.email)}</strong></span>
                          <button type="button" onClick={() => setRevealed((current) => ({ ...current, email: !current.email }))} disabled={!profile.email?.trim()} aria-label={revealed.email ? "Ocultar e-mail" : "Revelar e-mail"}>{revealed.email ? "Ocultar" : "Revelar"}</button>
                          <button type="button" onClick={() => void copyContact("email", profile.email)} disabled={!profile.email?.trim()} aria-label={copied === "email" ? "E-mail copiado" : "Copiar e-mail"}>{copied === "email" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}</button>
                        </div>
                        <div className="profile-contact-row">
                          <span className="profile-contact-icon"><Phone size={16} aria-hidden="true" /></span>
                          <span><small>Telefone</small><strong>{revealed.telefone ? show(profile.telefone) : maskPhone(profile.telefone)}</strong></span>
                          <button type="button" onClick={() => setRevealed((current) => ({ ...current, telefone: !current.telefone }))} disabled={!profile.telefone?.trim()} aria-label={revealed.telefone ? "Ocultar telefone" : "Revelar telefone"}>{revealed.telefone ? "Ocultar" : "Revelar"}</button>
                          <button type="button" onClick={() => void copyContact("telefone", profile.telefone)} disabled={!profile.telefone?.trim()} aria-label={copied === "telefone" ? "Telefone copiado" : "Copiar telefone"}>{copied === "telefone" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}</button>
                        </div>
                      </div>
                    </section>
                    <section className="profile-security-section" aria-labelledby="profile-security-title"><div><span className="profile-section-icon"><KeyRound size={15} aria-hidden="true" /></span><span><strong id="profile-security-title">Segurança da conta</strong><small>Receba por e-mail as instruções do fluxo de recuperação.</small></span></div><a href="#/redefinir" className="profile-recovery-link">Recuperar senha <ArrowRight size={17} aria-hidden="true" /></a></section>
                  </>
                )}

                <div className="profile-logout-area"><button className="profile-logout-button" type="button" onClick={exit}><LogOut size={17} aria-hidden="true" /><span><strong>Sair do sistema</strong><small>Encerrar a sessão neste aparelho</small></span><ArrowRight size={16} aria-hidden="true" /></button></div>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}
