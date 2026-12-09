import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import FirstAccess from "./pages/FirstAccess";
import Home from "./pages/Home";
import ResetPassword from "./pages/ResetPassword";
import ResetRequest from "./pages/ResetRequest";
import OfflineVaultPage from "./pages/OfflineVault";
import { getAuthenticatedProfile, signOut, type PerfilFuncional } from "./lib/auth";
import { OFFLINE_VAULT_OUTBOX_EVENT, offlineVault } from "./lib/offlineVault";
import { offlineSync } from "./lib/offlineSync";
import { supabase } from "./lib/supabase";
import { countUnreadMuralNotices } from "./lib/mural";
import brasaoGuarda from "./assets/brasao-guarda-pitangueiras.png";
import AuthenticatedAppShell from "@/components/AuthenticatedAppShell";
import type { JourneyContext } from "@/lib/approachJourneyContracts";
const Approaches = lazy(() => import("./pages/Approaches"));
const ApproachNew = lazy(() => import("./pages/ApproachNew"));
const ApproachJourney = lazy(() => import("./pages/ApproachJourney"));
const Consulta = lazy(() => import("./pages/Consulta"));
const Mural = lazy(() => import("./pages/Mural"));
const Reports = lazy(() => import("./pages/Reports"));
const AdminUsers = lazy(() => import("./pages/AdminUsers"));
const AdminGovernance = lazy(() => import("./pages/AdminGovernance"));

type Screen =
  | "login"
  | "first-access"
  | "reset-request"
  | "reset-password"
  | "offline-vault"
  | "dashboard"
  | "occurrences"
  | "retifications"
  | "retification-queue"
  | "occurrence-new"
  | "occurrence-quick"
  | "occurrence-complete"
  | "approaches"
  | "approach-new"
  | "consulta"
  | "mural"
  | "reports"
  | "users"
  | "governance";

type ProfileSeed = {
  email?: string | null;
  name?: string | null;
  cpf?: string | null;
};

type Route = { screen: Screen; tokenHash: string | null; draftId?: string | null; approachContext?: JourneyContext };

const LOCAL_DRAFT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Occurrences = lazy(() => import("./pages/Occurrences"));
const OccurrenceRetifications = lazy(() => import("./pages/OccurrenceRetifications"));
const OccurrenceRetificationQueue = lazy(() => import("./pages/OccurrenceRetificationQueue"));
const OcorrenciaNova = lazy(() => import("./pages/OcorrenciaNova"));
const OccurrenceQuickJourney = lazy(() => import("./pages/OccurrenceQuickJourney"));
const OccurrenceCompleteJourney = lazy(() => import("./pages/OccurrenceCompleteJourney"));

function readRoute(): Route {
  const raw = window.location.hash.replace(/^#/, "");
  const [path, query = ""] = raw.split("?");
  const params = new URLSearchParams(query);

  if (params.has("access_token") || params.get("type") === "recovery" || params.has("token_hash")) {
    return { screen: "reset-password", tokenHash: params.get("token_hash") };
  }
  if (path.startsWith("/redefinir-senha")) return { screen: "reset-password", tokenHash: params.get("token_hash") };
  if (path.startsWith("/redefinir")) return { screen: "reset-request", tokenHash: null };
  if (path.startsWith("/primeiro-acesso")) return { screen: "first-access", tokenHash: null };
  if (path.startsWith("/cofre-local")) return { screen: "offline-vault", tokenHash: null };
  // A rota de registro vem antes: /ocorrencias/nova não é detalhe de ocorrência.
  if (path.startsWith("/ocorrencias/nova")) {
    const draftCandidate = params.get("rascunho");
    if (params.get("modo") === "rapido") {
      return {
        screen: "occurrence-quick",
        tokenHash: null,
        draftId: draftCandidate && LOCAL_DRAFT_ID_PATTERN.test(draftCandidate) ? draftCandidate : null,
      };
    }
    if (params.get("modo") === "completo") {
      return {
        screen: "occurrence-complete",
        tokenHash: null,
        draftId: draftCandidate && LOCAL_DRAFT_ID_PATTERN.test(draftCandidate) ? draftCandidate : null,
      };
    }
    return {
      screen: "occurrence-new",
      tokenHash: null,
      draftId: draftCandidate && LOCAL_DRAFT_ID_PATTERN.test(draftCandidate) ? draftCandidate : null,
    };
  }
  if (path.startsWith("/abordagens/nova")) return { screen: "approach-new", tokenHash: null, approachContext: params.get("tipo") === "veiculos" ? "veiculo" : "pessoa" };
  if (path === "mural" || path.startsWith("/mural")) return { screen: "mural", tokenHash: null };
  if (path.startsWith("/relatorios")) return { screen: "reports", tokenHash: null };
  if (path.startsWith("/governanca")) return { screen: "governance", tokenHash: null };
  if (path.startsWith("/usuarios")) return { screen: "users", tokenHash: null };
  if (path.startsWith("/consulta")) return { screen: "consulta", tokenHash: null };
  if (path === "/retificacoes/fila") return { screen: "retification-queue", tokenHash: null };
  if (path === "/retificacoes" || path === "/retificacoes/nova") return { screen: "retifications", tokenHash: null };
  if (path.startsWith("/ocorrencias")) return { screen: "occurrences", tokenHash: null };
  if (path.startsWith("/abordagens") || path.startsWith("/pessoas") || path.startsWith("/veiculos")) return { screen: "approaches", tokenHash: null };
  if (path.startsWith("/inicio") || path.startsWith("/painel")) return { screen: "dashboard", tokenHash: null };
  return { screen: "login", tokenHash: null };
}

export default function App() {
  const [route, setRoute] = useState<Route>(() => readRoute());
  const [profileSeed, setProfileSeed] = useState<ProfileSeed>({});
  const [profile, setProfile] = useState<PerfilFuncional | null>(null);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState<number | null>(null);
  const [unreadMuralCount, setUnreadMuralCount] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const muralBadgeRevision = useRef(0);
  const activeProfileId = useRef<string | null>(null);

  useEffect(() => {
    if (activeProfileId.current !== null && activeProfileId.current !== profile?.id) offlineVault.lock();
    activeProfileId.current = profile?.id ?? null;
  }, [profile?.id]);

  const handleMuralUnreadCountChange = useCallback((count: number) => {
    muralBadgeRevision.current += 1;
    setUnreadMuralCount(count);
  }, []);

  useEffect(() => {
    if (!profile) {
      muralBadgeRevision.current += 1;
      setUnreadMuralCount(null);
      return;
    }
    const revision = ++muralBadgeRevision.current;
    void countUnreadMuralNotices().then((count) => {
      if (muralBadgeRevision.current === revision) setUnreadMuralCount(count);
    }).catch(() => {
      if (muralBadgeRevision.current === revision) setUnreadMuralCount(null);
    });
    return () => {
      if (muralBadgeRevision.current === revision) muralBadgeRevision.current += 1;
    };
  }, [profile?.id]);

  useEffect(() => {
    if (!sessionReady || !profile) return;
    let retryTimer: number | null = null;
    const scheduleRetry = async () => {
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      retryTimer = null;
      if (document.visibilityState !== "visible" || !offlineVault.isUnlocked(profile.id)) return;
      try {
        const items = await offlineVault.listOutbox(profile.id);
        const due = items.filter((item) => item.state === "queued" || item.state === "ambiguous")
          .map((item) => Date.parse(item.nextAttemptAt)).filter(Number.isFinite).sort((a, b) => a - b)[0];
        if (due !== undefined) {
          retryTimer = window.setTimeout(() => {
            if (document.visibilityState === "visible" && navigator.onLine) sync();
          }, Math.max(250, Math.min(2_147_000_000, due - Date.now())));
        }
      } catch { /* vault pode ter sido bloqueado durante a tentativa */ }
    };
    const sync = () => {
      void offlineSync.syncOwner(profile.id).catch(() => undefined).finally(() => { void scheduleRetry(); });
    };
    const onVisibility = () => { if (document.visibilityState === "visible") sync(); };
    sync();
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", sync);
    window.addEventListener(OFFLINE_VAULT_OUTBOX_EVENT, sync);
    return () => {
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", sync);
      window.removeEventListener(OFFLINE_VAULT_OUTBOX_EVENT, sync);
    };
  }, [profile?.id, sessionReady]);

  useEffect(() => {
    let active = true;
    const startingRoute = readRoute();
    const startingScreen = startingRoute.screen;
    const onHashChange = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHashChange);

    const subscription = supabase?.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "PASSWORD_RECOVERY") offlineVault.lock();
      if (event === "PASSWORD_RECOVERY") {
        setRoute({ screen: "reset-password", tokenHash: null });
      }
      if (event === "SIGNED_OUT") {
        setProfile(null);
        if (["dashboard", "occurrences", "retifications", "retification-queue", "occurrence-new", "occurrence-quick", "occurrence-complete", "approaches", "approach-new", "consulta", "mural", "reports", "users", "governance"].includes(readRoute().screen))
          setRoute({ screen: "login", tokenHash: null });
      }
    })?.data?.subscription;

    async function restoreSession() {
      const protectedScreen =
        startingScreen === "dashboard" || startingScreen === "occurrences" || startingScreen === "retifications" || startingScreen === "retification-queue" || startingScreen === "occurrence-new" || startingScreen === "occurrence-quick" || startingScreen === "occurrence-complete" || startingScreen === "approaches" || startingScreen === "approach-new" || startingScreen === "consulta" || startingScreen === "mural" || startingScreen === "reports" || startingScreen === "users" || startingScreen === "governance";
      if (supabase && (startingScreen === "login" || protectedScreen)) {
        const { data } = await supabase.auth.getSession();
        if (!active) return;

        if (data.session) {
          const restoredProfile = await getAuthenticatedProfile();
          if (!active) return;
          if (restoredProfile) {
            setProfile(restoredProfile);
            setRoute({
              screen:
                startingScreen === "occurrences" || startingScreen === "retifications" || startingScreen === "retification-queue" || startingScreen === "occurrence-new" || startingScreen === "occurrence-quick" || startingScreen === "occurrence-complete" || startingScreen === "approaches" || startingScreen === "approach-new" || startingScreen === "consulta" || startingScreen === "mural" || startingScreen === "reports" || startingScreen === "users" || startingScreen === "governance" ? startingScreen : "dashboard",
              tokenHash: null,
              draftId: startingRoute.draftId,
            });
            if (!protectedScreen) {
              window.history.replaceState(null, "", `${window.location.pathname}#/inicio`);
            }
          } else {
            await signOut();
            if (!active) return;
            setNotice("Sua sessão não está vinculada a um perfil ativo. Entre novamente.");
            setRoute({ screen: "login", tokenHash: null });
            window.history.replaceState(null, "", window.location.pathname);
          }
        } else if (protectedScreen) {
          setRoute({ screen: "login", tokenHash: null });
          window.history.replaceState(null, "", window.location.pathname);
        }
      }
      if (active) setSessionReady(true);
    }

    void restoreSession();
    return () => {
      active = false;
      window.removeEventListener("hashchange", onHashChange);
      subscription?.unsubscribe();
    };
  }, []);

  function goTo(screen: Screen, hash = "") {
    if (hash) {
      window.location.hash = hash;
      setRoute(readRoute());
    }
    else if (window.location.hash) window.location.hash = "";
    if (!hash) setRoute({ screen, tokenHash: null });
  }

  async function handleSignOut() {
    offlineVault.lock();
    await signOut();
    setProfile(null);
    setUnreadNotificationCount(null);
    muralBadgeRevision.current += 1;
    setUnreadMuralCount(null);
    setNotice("Você saiu do sistema com segurança.");
    goTo("login");
  }

  if (!sessionReady) {
    return (
      <main className="session-boot" role="status" aria-live="polite">
        <div className="session-boot-mark">
          <img src={brasaoGuarda} alt="Brasão da Guarda Municipal de Pitangueiras" />
          <span className="session-boot-ring" aria-hidden="true" />
        </div>
        <p className="eyebrow">Guarda Municipal · Pitangueiras</p>
        <h1>Preparando acesso seguro</h1>
        <p>Conferindo sua sessão de trabalho.</p>
      </main>
    );
  }

  if (route.screen === "reset-password") {
    return (
      <ResetPassword
        tokenHash={route.tokenHash}
        onDone={(message) => {
          setNotice(message ?? null);
          goTo("login");
        }}
      />
    );
  }

  if (route.screen === "offline-vault") {
    return <OfflineVaultPage onlineProfile={profile} onBack={() => profile ? goTo("dashboard", "#/inicio") : goTo("login")} onResumeOnlineDraft={(id) => goTo("occurrence-new", `#/ocorrencias/nova?rascunho=${encodeURIComponent(id)}`)} />;
  }

  if (route.screen === "reset-request") {
    return <ResetRequest onBack={() => goTo("login")} />;
  }

  if (route.screen === "first-access") {
    return (
      <FirstAccess
        initialEmail={profileSeed.email ?? ""}
        initialName={profileSeed.name ?? ""}
        initialCpf={profileSeed.cpf ?? ""}
        onCompleted={() => {
          setNotice("Cadastro concluído. Entre com seu CPF e sua data de nascimento.");
          goTo("login");
        }}
      />
    );
  }

  if (profile && (route.screen === "dashboard" || route.screen === "occurrences" || route.screen === "retifications" || route.screen === "retification-queue" || route.screen === "occurrence-new" || route.screen === "occurrence-quick" || route.screen === "occurrence-complete" || route.screen === "approaches" || route.screen === "approach-new" || route.screen === "consulta" || route.screen === "mural" || route.screen === "reports" || route.screen === "users" || route.screen === "governance")) {
    const activePage = route.screen === "dashboard" ? "inicio" : route.screen === "retifications" ? "retificacoes" : route.screen === "retification-queue" ? "fila-retificacoes" : route.screen === "approaches" || route.screen === "approach-new" ? "abordagens" : route.screen === "consulta" ? "consulta" : route.screen === "mural" ? "mural" : route.screen === "reports" ? "relatorios" : route.screen === "users" ? "usuarios" : route.screen === "governance" ? "governanca" : "ocorrencias";
    const fallback = route.screen === "dashboard"
      ? "Preparando seu painel"
          : route.screen === "occurrences"
        ? "Preparando ocorrências"
          : route.screen === "retifications" ? "Preparando suas retificações"
          : route.screen === "retification-queue" ? "Preparando fila de retificações"
          : route.screen === "approaches" || route.screen === "approach-new" ? "Preparando abordagens" : route.screen === "consulta" ? "Preparando consulta" : route.screen === "mural" ? "Preparando o Mural" : route.screen === "reports" ? "Preparando relatórios" : route.screen === "users" ? "Preparando usuários" : route.screen === "governance" ? "Preparando governança" : "Preparando registro";

    return (
      <AuthenticatedAppShell
        profile={profile}
        activePage={activePage}
        unreadCount={unreadNotificationCount}
        unreadMuralCount={unreadMuralCount}
        onSignOut={handleSignOut}
        onProfileUpdated={setProfile}
        onOpenOfflineVault={() => goTo("offline-vault", "#/cofre-local")}
      >
        <Suspense fallback={<main className="session-boot" role="status" aria-live="polite"><h1>{fallback}</h1><p>Carregando suas informações.</p></main>}>
          {route.screen === "dashboard" ? (
            <Dashboard profile={profile} onUnreadCountChange={setUnreadNotificationCount} />
          ) : route.screen === "occurrences" ? (
            <Occurrences profile={profile} />
          ) : route.screen === "retifications" ? (
            <OccurrenceRetifications profile={profile} />
          ) : route.screen === "retification-queue" ? (
            <OccurrenceRetificationQueue profile={profile} />
          ) : route.screen === "occurrence-quick" ? (
            <OccurrenceQuickJourney profile={profile} draftId={route.draftId ?? null} />
          ) : route.screen === "occurrence-complete" ? (
            <OccurrenceCompleteJourney profile={profile} draftId={route.draftId ?? null} />
          ) : route.screen === "approaches" ? (
            <Approaches profile={profile} />
          ) : route.screen === "approach-new" ? (
            <ApproachJourney profile={profile} context={route.approachContext ?? "pessoa"} />
          ) : route.screen === "mural" ? (
            <Mural profile={profile} onUnreadCountChange={handleMuralUnreadCountChange} />
          ) : route.screen === "consulta" ? (
            <Consulta profile={profile} />
          ) : route.screen === "reports" ? (
            <Reports profile={profile} />
          ) : route.screen === "users" ? (
            <AdminUsers profile={profile} />
          ) : route.screen === "governance" ? (
            <AdminGovernance profile={profile} />
          ) : (
            <OcorrenciaNova profile={profile} draftId={route.draftId ?? null} />
          )}
        </Suspense>
      </AuthenticatedAppShell>
    );
  }

  return (
    <Home
      notice={notice}
      onLoginSuccess={(nextProfile) => {
        setProfile(nextProfile);
        setUnreadNotificationCount(null);
        setNotice(null);
        goTo("dashboard", "#/inicio");
      }}
      onFirstAccess={(nextProfile) => {
        setProfileSeed(nextProfile);
        setNotice(null);
        goTo("first-access", "#/primeiro-acesso");
      }}
      onResetRequest={() => {
        setNotice(null);
        goTo("reset-request", "#/redefinir");
      }}
      onOpenOfflineVault={() => goTo("offline-vault", "#/cofre-local")}
    />
  );
}
