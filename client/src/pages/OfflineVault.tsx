import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, FileLock2, KeyRound, LockKeyhole, ShieldCheck, Trash2, WifiOff } from "lucide-react";
import "./OfflineVault.css";
import { getAuthenticatedProfile, type PerfilFuncional } from "@/lib/auth";
import {
  OFFLINE_VAULT_LIMITS,
  OfflineVaultError,
  OFFLINE_VAULT_LOCK_EVENT,
  offlineVault,
  type DraftSummary,
  type VaultProfile,
  type VaultUsage,
} from "@/lib/offlineVault";
import { offlineDraftsData, type QuickDraftRecord } from "@/lib/offlineDraftsData";
import { isOfflineVaultPilotEnabled } from "@/lib/offlineRollout";
import OfflineQuickDraftEditor from "@/pages/OfflineQuickDraftEditor";

type OfflineVaultPageProps = {
  onlineProfile: PerfilFuncional | null;
  onBack: () => void;
  onResumeOnlineDraft: (draftId: string) => void;
};

const VAULT_ENABLED = import.meta.env.VITE_OFFLINE_VAULT_ENABLED === "true";

function errorMessage(error: unknown): string {
  if (!(error instanceof OfflineVaultError)) return "Não foi possível concluir a operação local. Os dados existentes foram preservados.";
  switch (error.code) {
    case "wrong_secret_or_corrupt": return "Não foi possível desbloquear um cofre. Confira a frase ou tente novamente.";
    case "locked": return "O cofre está bloqueado. Desbloqueie-o novamente para continuar.";
    case "quota_exceeded": return "O espaço local disponível é insuficiente. Nenhum dado existente foi removido.";
    case "limit_exceeded": return "O limite local de armazenamento foi atingido. Exclua dados explicitamente ou libere espaço no dispositivo.";
    case "unsupported_version": return "Esta versão do cofre não é compatível. Os dados foram preservados; não limpe o armazenamento do navegador.";
    case "storage_unavailable": return "O navegador não disponibilizou armazenamento seguro. Nenhum dado foi gravado.";
    case "crypto_unavailable": return "A criptografia segura não está disponível neste navegador ou contexto.";
    case "blocked": return "Feche outras abas deste sistema e tente novamente. Os dados não foram alterados.";
    case "already_exists": return "Este perfil já possui um cofre neste dispositivo.";
    case "already_queued": return "Este rascunho já está reservado para envio. Remova a entrada local antes de editá-lo.";
    case "ambiguous_state": return "A intenção está em processamento ou aguarda confirmação do servidor. Ela foi preservada e não pode ser apagada agora.";
    case "not_found": return "O item solicitado não está disponível neste cofre.";
    default: return "Não foi possível concluir a operação local. Os dados existentes foram preservados.";
  }
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Data indisponível";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function modeLabel(mode: DraftSummary["mode"]): string {
  return mode === "bo_rapido" ? "BO Rápido" : "BO Completo";
}

function draftStateLabel(state: DraftSummary["state"]): string {
  const labels: Record<DraftSummary["state"], string> = {
    editing: "Em edição",
    ready: "Na fila local · ainda não enviado",
    syncing: "Sincronização em andamento",
    needs_auth: "Aguardando autenticação do mesmo perfil",
    needs_input: "Requer revisão dos dados",
    conflict: "Conflito · retry automático interrompido",
    permanent_error: "Falha permanente · revisão necessária",
    record_confirmed: "Registro confirmado no servidor",
    attachments_pending: "Registro confirmado · anexos pendentes",
    synced: "Sincronizado",
  };
  return labels[state];
}

export default function OfflineVaultPage({ onlineProfile, onBack, onResumeOnlineDraft }: OfflineVaultPageProps) {
  const [accounts, setAccounts] = useState(0);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [unlockSecret, setUnlockSecret] = useState("");
  const [createSecret, setCreateSecret] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [matches, setMatches] = useState<VaultProfile[]>([]);
  const [activeProfile, setActiveProfile] = useState<VaultProfile | null>(null);
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [activeDraft, setActiveDraft] = useState<QuickDraftRecord | null>(null);
  const [usage, setUsage] = useState<VaultUsage | null>(null);

  const refreshLocalStatus = useCallback(async () => {
    if (!VAULT_ENABLED) return;
    try {
      const [count, storage] = await Promise.all([offlineVault.accountCount(), offlineVault.getUsage()]);
      setAccounts(count);
      setUsage(storage);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, []);

  const refreshDrafts = useCallback(async (profileId: string) => {
    const summaries = await offlineDraftsData.listQuickDrafts(profileId);
    setDrafts(summaries);
    const storage = await offlineVault.getUsage();
    setUsage(storage);
  }, []);

  useEffect(() => {
    void refreshLocalStatus();
  }, [refreshLocalStatus]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    offlineVault.lock();
    setActiveProfile(null);
    setDrafts([]);
    setActiveDraft(null);
    setMatches([]);
    setUnlockSecret("");
    setCreateSecret("");
    setConfirmation("");
  }, [onlineProfile?.id]);

  useEffect(() => {
    const handleRemoteLock = () => {
      setActiveProfile(null);
      setDrafts([]);
      setActiveDraft(null);
      setMatches([]);
      setUnlockSecret("");
      setCreateSecret("");
      setConfirmation("");
      setNotice("O cofre foi bloqueado em outra aba. Os dados permanecem cifrados neste dispositivo.");
    };
    window.addEventListener(OFFLINE_VAULT_LOCK_EVENT, handleRemoteLock);
    return () => window.removeEventListener(OFFLINE_VAULT_LOCK_EVENT, handleRemoteLock);
  }, []);

  async function handleUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const found = await offlineVault.unlockAny(unlockSecret);
      setUnlockSecret("");
      if (found.length === 1) {
        offlineVault.activateOwner(found[0].id);
        setActiveProfile(found[0]);
        setMatches([]);
        setCreateSecret("");
        setConfirmation("");
        await refreshDrafts(found[0].id);
      } else {
        setMatches(found);
        setNotice("Mais de um perfil aceita esta frase. Escolha somente o perfil que você está retomando.");
      }
    } catch (caught) {
      setUnlockSecret("");
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleChooseProfile(profile: VaultProfile) {
    try {
      offlineVault.activateOwner(profile.id);
      setActiveProfile(profile);
      setMatches([]);
      setUnlockSecret("");
      setCreateSecret("");
      setConfirmation("");
      setError(null);
      await refreshDrafts(profile.id);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (createSecret !== confirmation) {
      setError("As duas frases locais não conferem.");
      return;
    }
    if (createSecret.length < OFFLINE_VAULT_LIMITS.minSecretChars || createSecret.length > OFFLINE_VAULT_LIMITS.maxSecretChars) {
      setError(`Use uma frase local entre ${OFFLINE_VAULT_LIMITS.minSecretChars} e ${OFFLINE_VAULT_LIMITS.maxSecretChars} caracteres.`);
      return;
    }
    if (!isOnline || !navigator.onLine || !onlineProfile) {
      setError("A criação do cofre exige conexão e um perfil ativo confirmado pelo servidor. Um cofre existente pode ser desbloqueado localmente.");
      return;
    }
    if (!isOfflineVaultPilotEnabled(onlineProfile.id)) {
      setError("O cofre local está em piloto controlado. Esta conta ainda não foi habilitada; nenhum dado foi gravado.");
      return;
    }

    setBusy(true);
    try {
      const confirmedProfile = await getAuthenticatedProfile();
      if (!navigator.onLine || !confirmedProfile || confirmedProfile.id !== onlineProfile.id) {
        throw new OfflineVaultError("not_found");
      }
      const displayName = confirmedProfile.apelido?.trim() || confirmedProfile.nome_completo?.trim() || "Perfil municipal";
      await offlineVault.createVault({ id: confirmedProfile.id, displayName }, createSecret);
      const localProfile = { id: confirmedProfile.id, displayName };
      setActiveProfile(localProfile);
      setMatches([]);
      setCreateSecret("");
      setConfirmation("");
      setNotice("Cofre criado e desbloqueado neste dispositivo. Guarde sua frase local: ela não pode ser recuperada pelo sistema.");
      await refreshLocalStatus();
      await refreshDrafts(localProfile.id);
    } catch (caught) {
      setCreateSecret("");
      setConfirmation("");
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function handleLock() {
    offlineVault.lock();
    setActiveProfile(null);
    setMatches([]);
    setDrafts([]);
    setActiveDraft(null);
    setUnlockSecret("");
    setCreateSecret("");
    setConfirmation("");
    setNotice("Cofre bloqueado. Os rascunhos permanecem cifrados neste dispositivo.");
  }

  async function handleDeleteVault() {
    if (!activeProfile) return;
    const confirmed = window.confirm(
      "Excluir este cofre apagará os rascunhos e anexos locais deste perfil neste dispositivo. A perda é irreversível e os dados não serão enviados ao servidor. Deseja continuar?",
    );
    if (!confirmed) return;
    try {
      await offlineVault.deleteVault(activeProfile.id, true);
      setActiveProfile(null);
      setDrafts([]);
      setActiveDraft(null);
      setMatches([]);
      setNotice("Cofre local excluído. Nenhum dado foi enviado ao servidor.");
      await refreshLocalStatus();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleDeleteDraft(draft: DraftSummary) {
    if (!activeProfile) return;
    const confirmed = window.confirm(
      `Excluir este rascunho ${modeLabel(draft.mode)} e seus anexos deste dispositivo? Esta ação é irreversível e o conteúdo não sincronizado será perdido.`,
    );
    if (!confirmed) return;
    try {
      await offlineVault.deleteDraft(activeProfile.id, draft.id, true);
      if (activeDraft?.summary.id === draft.id) setActiveDraft(null);
      await refreshDrafts(activeProfile.id);
      setNotice("Rascunho e anexos removidos explicitamente deste dispositivo.");
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleResumeDraft(draft: DraftSummary) {
    if (!activeProfile || draft.state === "ready") return;
    setError(null);
    setNotice(null);
    try {
      const record = await offlineDraftsData.getQuickDraft(activeProfile.id, draft.id);
      setActiveDraft(record);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <main className="offline-vault-page">
      <div className="offline-vault-container">
        <button className="offline-vault-back" type="button" onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" /> Voltar
        </button>

        <header className="offline-vault-header">
          <span className="offline-vault-mark"><FileLock2 size={25} aria-hidden="true" /></span>
          <div>
            <p className="offline-vault-eyebrow">Guarda Municipal · Pitangueiras</p>
            <h1>Cofre local</h1>
            <p>Rascunhos cifrados neste dispositivo, separados por perfil.</p>
          </div>
        </header>

        {!VAULT_ENABLED ? (
          <section className="offline-vault-card offline-vault-gate" aria-labelledby="vault-gate-title">
            <span className="offline-vault-state-icon"><ShieldCheck size={23} aria-hidden="true" /></span>
            <h2 id="vault-gate-title">Persistência local ainda desativada</h2>
            <p>A criação de cofres e a gravação de dados pessoais ficam bloqueadas até o aceite do checklist de segurança.</p>
            <p>Nenhum rascunho ou dado pessoal novo será salvo nesta tela. Este modo não concede acesso a funções do servidor.</p>
            <div className="offline-vault-security-note"><LockKeyhole size={15} aria-hidden="true" /> A proteção local não cobre ataques XSS na mesma origem.</div>
          </section>
        ) : (
          <>
            <section className="offline-vault-local-only" role="note">
              <WifiOff size={17} aria-hidden="true" />
              <span>Modo local limitado. Desbloquear permite apenas consultar e editar rascunhos deste perfil; não autoriza escrita no servidor.</span>
            </section>

            {error && <p className="offline-vault-feedback is-error" role="alert">{error}</p>}
            {notice && <p className="offline-vault-feedback is-notice" role="status">{notice}</p>}

            {activeProfile ? (
              <>
                <section className="offline-vault-card offline-vault-active" aria-labelledby="vault-active-title">
                  <div className="offline-vault-section-heading">
                    <div>
                      <p className="offline-vault-eyebrow">Perfil local desbloqueado</p>
                      <h2 id="vault-active-title">{activeProfile.displayName}</h2>
                    </div>
                    <button className="offline-vault-secondary" type="button" onClick={handleLock}>
                      <LockKeyhole size={15} aria-hidden="true" /> Bloquear
                    </button>
                  </div>
                  <p>Este nome foi descriptografado apenas para identificação local. A sessão offline não habilita gravações no Supabase.</p>
                </section>

                {activeDraft ? (
                  <OfflineQuickDraftEditor
                    ownerProfileId={activeProfile.id}
                    record={activeDraft}
                    onBack={() => setActiveDraft(null)}
                    onSaved={() => { void refreshDrafts(activeProfile.id); }}
                  />
                ) : (
                <section className="offline-vault-card" aria-labelledby="vault-drafts-title">
                  <div className="offline-vault-section-heading">
                    <div><p className="offline-vault-eyebrow">Somente neste dispositivo</p><h2 id="vault-drafts-title">Rascunhos</h2></div>
                    {usage && <span className="offline-vault-usage">{formatBytes(usage.storedBytes)} / {formatBytes(usage.limitBytes)}</span>}
                  </div>
                  {drafts.length ? (
                    <ul className="offline-vault-draft-list">
                      {drafts.map((draft) => (
                        <li key={draft.id}>
                          <div>
                            <strong>{modeLabel(draft.mode)}</strong>
                            <span>{draftStateLabel(draft.state)} · {draft.attachmentCount} anexo(s)</span>
                            <small>Atualizado em {formatDate(draft.updatedAt)}</small>
                          </div>
                          <div className="offline-vault-draft-actions">
                            <button className="offline-vault-secondary" type="button" disabled={draft.mode !== "bo_rapido" || draft.state !== "editing"} onClick={() => void handleResumeDraft(draft)}>
                              {draft.state === "editing" ? "Editor local" : "Consultar estado"}
                            </button>
                            {draft.mode === "bo_rapido" && draft.state === "editing" && isOnline && onlineProfile?.id === activeProfile.id ? (
                              <button className="offline-vault-primary" type="button" onClick={() => onResumeOnlineDraft(draft.id)}>
                                Retomar no BO Rápido
                              </button>
                            ) : null}
                            <button className="offline-vault-delete" type="button" onClick={() => void handleDeleteDraft(draft)} aria-label={`Excluir ${modeLabel(draft.mode)} atualizado em ${formatDate(draft.updatedAt)}`}>
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="offline-vault-empty">Não há rascunhos locais neste cofre.</p>
                  )}
                  <p className="offline-vault-note">A exclusão nunca é automática. Confira a idade e a cota antes de remover conteúdo não sincronizado.</p>
                </section>
                )}

                <section className="offline-vault-danger-zone" aria-label="Ações irreversíveis">
                  <div><strong>Excluir cofre deste dispositivo</strong><span>Apaga definitivamente todos os rascunhos e anexos locais deste perfil.</span></div>
                  <button type="button" onClick={() => void handleDeleteVault()}><Trash2 size={15} aria-hidden="true" /> Excluir cofre</button>
                </section>
              </>
            ) : matches.length > 1 ? (
              <section className="offline-vault-card" aria-labelledby="vault-select-title">
                <p className="offline-vault-eyebrow">Perfis desbloqueáveis</p>
                <h2 id="vault-select-title">Escolha o perfil que você está retomando</h2>
                <div className="offline-vault-profile-options">
                  {matches.map((match) => (
                    <button type="button" key={match.id} onClick={() => void handleChooseProfile(match)}>
                      <span>{match.displayName}</span><small>{match.id.slice(0, 8)}…</small>
                    </button>
                  ))}
                </div>
                <p className="offline-vault-note">Após a escolha, os demais perfis permanecem bloqueados. Use frases diferentes em dispositivo compartilhado.</p>
              </section>
            ) : (
              <div className="offline-vault-grid">
                <section className="offline-vault-card" aria-labelledby="vault-unlock-title">
                  <p className="offline-vault-eyebrow">Retomar neste dispositivo</p>
                  <h2 id="vault-unlock-title">Desbloquear cofre</h2>
                  <form className="offline-vault-form" onSubmit={(event) => void handleUnlock(event)}>
                    <label htmlFor="vault-secret">Frase local de desbloqueio</label>
                    <input id="vault-secret" type="password" autoComplete="off" value={unlockSecret} onChange={(event) => setUnlockSecret(event.target.value)} minLength={OFFLINE_VAULT_LIMITS.minSecretChars} maxLength={OFFLINE_VAULT_LIMITS.maxSecretChars} required disabled={busy} />
                    <small>Esta frase é separada da senha do sistema e não pode ser recuperada pelo aplicativo.</small>
                    <button className="offline-vault-primary" type="submit" disabled={busy || accounts === 0}>
                      <KeyRound size={15} aria-hidden="true" /> {busy ? "Desbloqueando…" : "Desbloquear"}
                    </button>
                    {accounts === 0 && <p className="offline-vault-note">Não há cofre criado neste dispositivo.</p>}
                  </form>
                </section>

                <section className="offline-vault-card" aria-labelledby="vault-create-title">
                  <p className="offline-vault-eyebrow">Novo neste dispositivo</p>
                  <h2 id="vault-create-title">Criar cofre</h2>
                  {onlineProfile && isOnline ? (
                    <form className="offline-vault-form" onSubmit={(event) => void handleCreate(event)}>
                      <p>O perfil ativo será conferido novamente no servidor antes da criação. Conteúdo pessoal ficará cifrado neste navegador.</p>
                      <label htmlFor="vault-new-secret">Crie uma frase local (mínimo {OFFLINE_VAULT_LIMITS.minSecretChars} caracteres)</label>
                    <input id="vault-new-secret" type="password" autoComplete="off" value={createSecret} onChange={(event) => setCreateSecret(event.target.value)} minLength={OFFLINE_VAULT_LIMITS.minSecretChars} maxLength={OFFLINE_VAULT_LIMITS.maxSecretChars} required disabled={busy} />
                      <label htmlFor="vault-confirm-secret">Repita a frase local</label>
                      <input id="vault-confirm-secret" type="password" autoComplete="off" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} maxLength={OFFLINE_VAULT_LIMITS.maxSecretChars} required disabled={busy} />
                      <small>Se esquecer a frase, o sistema não poderá recuperar o conteúdo cifrado.</small>
                      <button className="offline-vault-primary" type="submit" disabled={busy}>
                        <FileLock2 size={15} aria-hidden="true" /> {busy ? "Criando cofre…" : "Criar cofre local"}
                      </button>
                    </form>
                  ) : (
                    <div className="offline-vault-signin-needed">
                      <p>{isOnline ? "Para criar um cofre, entre online com um perfil ativo. Um cofre existente pode ser desbloqueado sem sessão do servidor." : "A criação do cofre fica indisponível sem conexão; ela exige confirmação atual do perfil pelo servidor. Um cofre existente pode ser desbloqueado localmente."}</p>
                      {isOnline ? <button className="offline-vault-secondary" type="button" onClick={onBack}>Ir para o acesso online</button> : null}
                    </div>
                  )}
                </section>
              </div>
            )}

            {usage && (
              <p className="offline-vault-footnote">
                Armazenamento do vault: {formatBytes(usage.storedBytes)} de {formatBytes(usage.limitBytes)}. Cota do navegador: {usage.browserUsageBytes === null || usage.browserQuotaBytes === null ? "não informada" : `${formatBytes(usage.browserUsageBytes)} de ${formatBytes(usage.browserQuotaBytes)}`}.
              </p>
            )}

            <div className="offline-vault-security-note"><ShieldCheck size={15} aria-hidden="true" /> XSS na mesma origem e captura enquanto desbloqueado permanecem fora da proteção da cifra local.</div>
          </>
        )}
      </div>
    </main>
  );
}
