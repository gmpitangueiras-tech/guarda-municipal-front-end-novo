import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  BarChart3,
  Bug,
  CheckCircle2,
  ClipboardList,
  ClipboardCheck,
  Cloud,
  Clock3,
  LoaderCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCog,
  UsersRound,
  Wifi,
  XCircle,
} from "lucide-react";
import type { PerfilFuncional } from "@/lib/auth";
import {
  AdminGovernanceError,
  getAdminHealth,
  getAdminSecurityMetrics,
  getAdminSummary,
  type AdminHealth,
  type AdminSecurityMetrics,
  type AdminSummary,
} from "@/lib/adminGovernance";
import AdminAccessLogsSection from "@/components/admin/AdminAccessLogsSection";
import AdminAuditSection from "@/components/admin/AdminAuditSection";
import AdminIncidentsSection from "@/components/admin/AdminIncidentsSection";
import AdminPendingGovernanceSection from "@/components/admin/AdminPendingGovernanceSection";
import AdminSyncSection from "@/components/admin/AdminSyncSection";
import AdminLifecycleSection from "@/components/admin/AdminLifecycleSection";
import "./AdminGovernance.css";

type LoadState<T> = {
  loading: boolean;
  data: T | null;
  error: AdminGovernanceError | null;
};

type AdminGovernanceProps = {
  profile: PerfilFuncional;
};

const initialState = <T,>(): LoadState<T> => ({ loading: true, data: null, error: null });

function isAdministrator(profile: PerfilFuncional) {
  const role = (profile.perfil ?? "").trim().toLowerCase();
  return profile.status === "ativo" && (role === "administrador" || role === "admin");
}

function errorMessage(error: AdminGovernanceError | null) {
  if (!error) return "Não foi possível carregar esta seção.";
  if (error.kind === "unavailable") return "Este serviço ainda não está disponível no ambiente remoto.";
  return error.message;
}

function formatNumber(value: number | null | undefined) {
  return value === null || value === undefined ? "—" : new Intl.NumberFormat("pt-BR").format(value);
}

function formatDate(value: string | null | undefined) {
  if (!value) return "Não informado";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Não informado";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(date);
}

function stateLabel(value: string | null | undefined) {
  if (value === "operacional") return "Operacional";
  if (value === "degradado") return "Degradado";
  if (value === "indisponivel") return "Indisponível";
  return "Não informado";
}

function SectionState<T>({ state, label, onRetry }: { state: LoadState<T>; label: string; onRetry: () => void }) {
  if (state.loading && !state.data) {
    return <div className="governance-state" role="status" aria-live="polite"><LoaderCircle className="spin" size={22} /><span>Carregando {label.toLowerCase()}…</span></div>;
  }
  if (state.error && !state.data) {
    return <div className="governance-state is-error" role="alert"><AlertCircle size={22} /><div><strong>{errorMessage(state.error)}</strong><span>A seção foi mantida separada das demais para permitir uma nova tentativa.</span><button type="button" onClick={onRetry}><RefreshCw size={14} /> Tentar novamente</button></div></div>;
  }
  return null;
}

function MetricCard({ icon, label, value, detail, tone = "blue" }: { icon: React.ReactNode; label: string; value: string; detail: string; tone?: string }) {
  return <article className={`governance-metric is-${tone}`}><span className="governance-metric-icon" aria-hidden="true">{icon}</span><span className="governance-metric-label">{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}

function SummaryContent({ data }: { data: AdminSummary }) {
  return <div className="governance-metric-grid">
    <MetricCard icon={<UsersRound size={18} />} label="Usuários" value={formatNumber(data.usuarios.total)} detail={`${formatNumber(data.usuarios.ativos)} ativos`} />
    <MetricCard icon={<UserCog size={18} />} label="Administradores" value={formatNumber(data.usuarios.perfis.administrador ?? data.usuarios.perfis.admin ?? null)} detail="perfil administrativo" tone="plum" />
    <MetricCard icon={<Clock3 size={18} />} label="Acessos registrados" value={formatNumber(data.acessos_registrados)} detail="conforme o backend" tone="green" />
    <MetricCard icon={<Bug size={18} />} label="Incidentes abertos" value={formatNumber(data.erros_abertos)} detail={data.erros_abertos ? "requer análise" : "sistema saudável"} tone={data.erros_abertos ? "red" : "green"} />
  </div>;
}

function HealthContent({ data }: { data: AdminHealth }) {
  return <div className="governance-health-content"><div className={`governance-health-summary is-${data.estado}`}><span className="governance-health-dot" aria-hidden="true" /><div><strong>{stateLabel(data.estado)}</strong><small>Atualizado em {formatDate(data.atualizado_em)}</small></div><span className="governance-health-version">Versão {data.versao || "—"}</span></div><div className="governance-service-grid">{data.servicos.map((service) => <article className="governance-service" key={service.id}><div><strong>{service.nome}</strong><span className={`governance-service-status is-${service.estado}`}>{stateLabel(service.estado)}</span></div><small>{service.detalhe || (service.latencia_ms === null ? "Sem detalhe adicional" : `${service.latencia_ms} ms`)}</small></article>)}</div></div>;
}

function SecurityContent({ data }: { data: AdminSecurityMetrics }) {
  return <div className="governance-security-content"><div className="governance-security-totals"><div><span>Acessos</span><strong>{formatNumber(data.totais.accesses)}</strong></div><div><span>Logins válidos</span><strong>{formatNumber(data.totais.successful_logins)}</strong></div><div className="is-warning"><span>Falhas</span><strong>{formatNumber(data.totais.failed_logins)}</strong></div><div className="is-danger"><span>Bloqueios</span><strong>{formatNumber(data.totais.blocked_logins)}</strong></div><div className="is-purple"><span>Exportações</span><strong>{formatNumber(data.totais.exports)}</strong></div></div><p className="governance-privacy-note"><ShieldCheck size={15} /> Métricas agregadas, sem identificadores pessoais na visão geral. Período: {data.desde || "—"} a {data.ate || "—"}.</p></div>;
}

function SectionCard<T>({ id, eyebrow, title, description, icon, state, label, onRetry, children }: { id: string; eyebrow: string; title: string; description: string; icon: React.ReactNode; state: LoadState<T>; label: string; onRetry: () => void; children: (data: T) => React.ReactNode }) {
  return <section id={id} className="governance-card" aria-labelledby={`${id}-title`}><header className="governance-card-header"><div className="governance-card-heading"><span className="governance-card-icon" aria-hidden="true">{icon}</span><div><p>{eyebrow}</p><h2 id={`${id}-title`}>{title}</h2><span>{description}</span></div></div>{state.loading && state.data ? <span className="governance-card-updating" role="status"><RefreshCw className="spin" size={13} /> Atualizando</span> : null}</header><SectionState state={state} label={label} onRetry={onRetry} />{state.data ? children(state.data) : null}</section>;
}

export default function AdminGovernance({ profile }: AdminGovernanceProps) {
  const [summary, setSummary] = useState<LoadState<AdminSummary>>(initialState);
  const [health, setHealth] = useState<LoadState<AdminHealth>>(initialState);
  const [security, setSecurity] = useState<LoadState<AdminSecurityMetrics>>(initialState);
  const requestRevision = useRef(0);

  const loadSection = useCallback(async <T,>(loader: () => Promise<{ data: T }>, setter: React.Dispatch<React.SetStateAction<LoadState<T>>>) => {
    const revision = ++requestRevision.current;
    setter((current) => ({ ...current, loading: true, error: null }));
    try {
      const result = await loader();
      if (revision !== requestRevision.current) return;
      setter({ loading: false, data: result.data, error: null });
    } catch (cause) {
      if (revision !== requestRevision.current) return;
      const error = cause instanceof AdminGovernanceError ? cause : new AdminGovernanceError("Não foi possível carregar esta seção.");
      setter((current) => ({ loading: false, data: current.data, error }));
    }
  }, []);

  const loadSummary = useCallback(() => loadSection(getAdminSummary, setSummary), [loadSection]);
  const loadHealth = useCallback(() => loadSection(getAdminHealth, setHealth), [loadSection]);
  const loadSecurity = useCallback(() => loadSection(() => getAdminSecurityMetrics({}, undefined), setSecurity), [loadSection]);

  useEffect(() => {
    if (!isAdministrator(profile)) return;
    void loadSummary();
    void loadHealth();
    void loadSecurity();
  }, [loadHealth, loadSecurity, loadSummary, profile]);

  const updating = summary.loading || health.loading || security.loading;
  const profileLabel = useMemo(() => profile.apelido?.trim() || profile.nome_completo?.trim() || "Administrador", [profile.apelido, profile.nome_completo]);

  function scrollTo(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function refreshAll() {
    void loadSummary();
    void loadHealth();
    void loadSecurity();
  }

  if (!isAdministrator(profile)) {
    return <main className="governance-page"><div className="governance-denied"><span><ShieldAlert size={27} /></span><p className="governance-eyebrow">ÁREA RESTRITA</p><h1>Acesso não autorizado</h1><p>Somente Administradores ativos podem consultar a Governança Administrativa.</p><a href="#/inicio">Voltar ao início</a></div></main>;
  }

  return <main className="governance-page">
    <header className="governance-hero"><div className="governance-hero-copy"><p className="governance-eyebrow"><ShieldCheck size={13} /> CENTRAL DE COMANDO · ADMINISTRADOR</p><h1>Governança Administrativa</h1><p>Controle de acessos, rastreabilidade e saúde operacional em uma visão protegida.</p><div className="governance-hero-meta"><span><UserCog size={13} /> {profileLabel}</span><span><Wifi size={13} /> Sessão administrativa ativa</span><span><ShieldCheck size={13} /> Dados conforme seu acesso</span></div></div><div className="governance-hero-actions"><span className="governance-live-badge"><i aria-hidden="true" /> {summary.data?.erros_abertos ? "Atenção" : "Monitoramento"}</span><button className="governance-refresh" type="button" onClick={refreshAll} disabled={updating} aria-busy={updating}><RefreshCw className={updating ? "spin" : undefined} size={15} /> {updating ? "Atualizando…" : "Atualizar dados"}</button></div></header>

    <nav className="governance-section-nav" aria-label="Seções da governança"><button type="button" className="is-active" onClick={() => scrollTo("governance-overview")}><BarChart3 size={15} /> Visão geral</button><button type="button" onClick={() => scrollTo("governance-health")}><Activity size={15} /> Saúde operacional</button><button type="button" onClick={() => scrollTo("governance-security")}><ShieldCheck size={15} /> Segurança</button><button type="button" onClick={() => scrollTo("governance-pending")}><ClipboardCheck size={15} /> Pendências</button><button type="button" onClick={() => scrollTo("governance-sync")}><Cloud size={15} /> Sincronização</button><button type="button" onClick={() => scrollTo("governance-incidents")}><Bug size={15} /> Incidentes</button><button type="button" onClick={() => scrollTo("governance-access-logs")}><Clock3 size={15} /> Logs de acesso</button><button type="button" onClick={() => scrollTo("governance-audit")}><ClipboardList size={15} /> Auditoria</button><button type="button" onClick={() => scrollTo("governance-lifecycle")}><ShieldCheck size={15} /> Privacidade</button><a href="#/usuarios"><UserCog size={15} /> Pessoas e acessos</a></nav>

    <section id="governance-overview" className="governance-overview" aria-labelledby="governance-overview-title"><div className="governance-section-heading"><div><p className="governance-eyebrow">VISÃO CONSOLIDADA</p><h2 id="governance-overview-title">Indicadores administrativos</h2><span>Os dados são carregados separadamente para que uma indisponibilidade não oculte as demais seções.</span></div><span className="governance-secure-chip"><ShieldCheck size={14} /> Somente administradores</span></div><SectionState state={summary} label="indicadores" onRetry={loadSummary} />{summary.data ? <SummaryContent data={summary.data} /> : null}<div className="governance-quick-card"><div><span className="governance-card-kicker">AÇÃO RÁPIDA</span><h3>Pessoas e acessos</h3><p>Consulte perfis funcionais, situação e dados administrativos permitidos pelo contrato atual.</p></div><a href="#/usuarios"><UserCog size={16} /> Abrir gestão de usuários</a></div></section>

    <SectionCard id="governance-health" eyebrow="OBSERVABILIDADE" title="Saúde operacional" description="Estado agregado dos serviços informados pelo backend." icon={<Activity size={19} />} state={health} label="saúde operacional" onRetry={loadHealth}>{(data) => <HealthContent data={data} />}</SectionCard>
    <SectionCard id="governance-security" eyebrow="ANALYTICS · ACESSOS" title="Segurança e tentativas" description="Métricas agregadas sem identificadores pessoais na visão geral." icon={<ShieldCheck size={19} />} state={security} label="métricas de segurança" onRetry={loadSecurity}>{(data) => <SecurityContent data={data} />}</SectionCard>
    <AdminPendingGovernanceSection />
    <AdminSyncSection />
    <AdminIncidentsSection />
    <AdminAccessLogsSection />
    <AdminAuditSection />
    <AdminLifecycleSection />

    <section className="governance-next-sections" aria-label="Seções planejadas"><div className="governance-next-heading"><div><p className="governance-eyebrow">PRÓXIMAS SEÇÕES</p><h2>Governança em expansão</h2><span>Estas áreas já possuem contratos tipados, mas aguardam backend e homologação antes de serem exibidas como operacionais.</span></div></div><div className="governance-next-grid"><article><span><CheckCircle2 size={17} /></span><div><strong>Contratos adicionais e homologação</strong><small>Operações restantes aguardam backend e validação formal.</small></div><XCircle size={15} aria-label="Aguardando backend" /></article></div></section>
    <p className="governance-footer-note"><ShieldCheck size={14} /> A tela não exibe dados fictícios quando o serviço remoto está indisponível. As fixtures da Fase 1 existem somente para testes controlados.</p>
  </main>;
}
