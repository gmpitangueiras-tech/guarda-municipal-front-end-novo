import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Bell, KeyRound, WifiOff } from "lucide-react";
import type { PerfilFuncional } from "@/lib/auth";
import brasaoGuarda from "@/assets/brasao-guarda-pitangueiras.png";
import DashboardBottomNav from "@/components/DashboardBottomNav";
import ProfileAvatar from "@/components/ProfileAvatar";
import "./OfflineAppShell.css";

type ActivePage = "inicio" | "ocorrencias" | "retificacoes" | "fila-retificacoes" | "abordagens" | "consulta" | "mural" | "relatorios" | "usuarios" | "governanca";

type AuthenticatedAppShellProps = {
  profile: PerfilFuncional;
  activePage: ActivePage;
  unreadCount: number | null;
  unreadMuralCount: number | null;
  onSignOut: () => Promise<void>;
  onProfileUpdated: (profile: PerfilFuncional) => void;
  onOpenOfflineVault: () => void;
  children: ReactNode;
};

export default function AuthenticatedAppShell({
  profile,
  activePage,
  unreadCount,
  unreadMuralCount,
  onSignOut,
  onProfileUpdated,
  onOpenOfflineVault,
  children,
}: AuthenticatedAppShellProps) {
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const offlineDialogRef = useRef<HTMLDivElement>(null);
  const offlineVaultButtonRef = useRef<HTMLButtonElement>(null);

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
    if (!isOnline) offlineDialogRef.current?.focus();
  }, [isOnline]);

  function keepOfflineDialogFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab") return;
    event.preventDefault();
    offlineVaultButtonRef.current?.focus();
  }

  function openOfflineVaultFromOverlay() {
    const confirmed = window.confirm(
      "A tela atual ainda não tem salvamento offline. Ao abrir o cofre, o conteúdo que existe somente nesta tela será perdido. Deseja continuar?",
    );
    if (confirmed) onOpenOfflineVault();
  }

  function openNotifications() {
    const currentPath = window.location.hash.split("?")[0];
    if (currentPath === "#/inicio" || currentPath === "#/painel") {
      window.dispatchEvent(new Event("gm:open-notifications"));
    } else {
      window.location.hash = "#/inicio?abrir=notificacoes";
    }
  }

  const notificationLabel = unreadCount === null
    ? "Abrir notificações"
    : `Notificações: ${unreadCount} não lidas`;

  return (
    <>
      <div
        className="dashboard-shell dashboard-theme-blue authenticated-app-shell"
        inert={!isOnline}
        aria-hidden={isOnline ? undefined : true}
      >
        <header className="dashboard-topbar">
        <a className="dashboard-brand" href="#/inicio" aria-label="Início da Guarda Municipal">
          <span className="dashboard-brand-mark"><img src={brasaoGuarda} alt="" /></span>
          <span><strong>Guarda Municipal</strong><small>Pitangueiras — PR</small></span>
        </a>
        <div className="dashboard-topbar-actions">
          <button
            className="dashboard-bell"
            type="button"
            onClick={openNotifications}
            aria-label={notificationLabel}
          >
            <Bell size={19} aria-hidden="true" />
            {unreadCount !== null && unreadCount > 0 ? (
              <span className="dashboard-bell-count">{unreadCount > 99 ? "99+" : unreadCount}</span>
            ) : null}
          </button>
          <button
            className="dashboard-vault-entry"
            type="button"
            onClick={onOpenOfflineVault}
            aria-label="Abrir cofre local de rascunhos"
            title="Cofre local"
          >
            <KeyRound size={18} aria-hidden="true" />
          </button>
          <div className="dashboard-user-presence" role="status" aria-label={`Modo ${isOnline ? "online" : "offline"}`}>
            <span className={`dashboard-user-avatar-wrap ${isOnline ? "is-online" : "is-offline"}`}>
              <ProfileAvatar className="dashboard-user-avatar" photoUrl={profile.foto_url} name={profile.apelido || profile.nome_completo} />
              <i className="dashboard-user-presence-dot" aria-hidden="true" />
            </span>
            <span className="dashboard-user-presence-label">{isOnline ? "Online" : "Offline"}</span>
          </div>
        </div>
        </header>

        {children}

        <DashboardBottomNav
          profile={profile}
          activePage={activePage}
          unreadMuralCount={unreadMuralCount}
          onSignOut={onSignOut}
          onOpenNotifications={openNotifications}
          onProfileUpdated={onProfileUpdated}
        />
      </div>
      {!isOnline && createPortal(
        <div className="offline-access-overlay">
          <section
            ref={offlineDialogRef}
            className="offline-access-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="offline-access-title"
            aria-describedby="offline-access-description offline-access-warning"
            tabIndex={-1}
            onKeyDown={keepOfflineDialogFocus}
          >
            <span className="offline-access-dialog__icon"><WifiOff size={21} aria-hidden="true" /></span>
            <h1 id="offline-access-title">Acesso ao servidor pausado</h1>
            <p id="offline-access-description">O navegador sinalizou que está sem conexão. As telas autenticadas ficam bloqueadas; nenhuma ação offline será tratada como gravada ou confirmada no servidor.</p>
            <p className="offline-access-dialog__warning" id="offline-access-warning">Este formulário ainda não tem salvamento offline. Mantenha esta aba aberta e aguarde a rede voltar. Sair desta tela ou recarregar pode descartar o conteúdo que está apenas na memória.</p>
            <button
              ref={offlineVaultButtonRef}
              className="offline-access-dialog__action"
              type="button"
              onClick={openOfflineVaultFromOverlay}
            >
              <KeyRound size={16} aria-hidden="true" /> Abrir cofre local
            </button>
            <small className="offline-access-dialog__hint">O estado “online” do navegador também não confirma que o servidor esteja acessível; operações no servidor só são concluídas com uma resposta válida.</small>
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}
