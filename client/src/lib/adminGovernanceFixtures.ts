import type {
  AdminAccessLog,
  AdminAuditLog,
  AdminHealth,
  AdminIncident,
  AdminSecurityMetrics,
  AdminSummary,
  GovernancePendingDetail,
  GovernancePendingItem,
  LifecycleOverview,
  PermissionReview,
  SyncMetrics,
} from "./adminGovernance";

const actor = Object.freeze({
  id: "00000000-0000-4000-8000-000000000001",
  nome: "Conta sintética Administrador",
  matricula: "SINT-ADM-001",
  perfil: "administrador",
});

export const adminSummaryFixture: AdminSummary = Object.freeze({
  versao: "fixture-local",
  usuarios: Object.freeze({ total: 3, ativos: 3, perfis: Object.freeze({ guarda: 1, supervisor: 1, administrador: 1 }) }),
  acessos_registrados: 12,
  erros_abertos: 0,
  pendencias: 1,
  ultimo_login: "2026-12-08T12:00:00.000Z",
  atualizado_em: "2026-12-08T12:01:00.000Z",
});

export const adminHealthFixture: AdminHealth = Object.freeze({
  estado: "operacional",
  versao: "fixture-local",
  atualizado_em: "2026-12-08T12:01:00.000Z",
  servicos: Object.freeze([
    Object.freeze({ id: "auth", nome: "Autenticação", estado: "operacional", latencia_ms: 42, atualizado_em: "2026-12-08T12:01:00.000Z", detalhe: null }),
    Object.freeze({ id: "governance", nome: "Governança", estado: "operacional", latencia_ms: 58, atualizado_em: "2026-12-08T12:01:00.000Z", detalhe: null }),
  ]),
});

export const adminSecurityMetricsFixture: AdminSecurityMetrics = Object.freeze({
  desde: "2026-12-02",
  ate: "2026-12-08",
  totais: Object.freeze({ accesses: 12, successful_logins: 9, failed_logins: 2, blocked_logins: 1, exports: 0 }),
  serie: Object.freeze([
    Object.freeze({ data: "2026-12-08", accesses: 12, successful_logins: 9, failed_logins: 2, blocked_logins: 1, exports: 0 }),
  ]),
  alertas: Object.freeze([]),
});

export const adminAccessLogFixture: AdminAccessLog = Object.freeze({
  id: "00000000-0000-4000-8000-000000000010",
  criado_em: "2026-12-08T12:00:00.000Z",
  acao: "login",
  resultado: "sucesso",
  ator: actor,
  origem: "fixture-local",
  entidade: "sessao",
  entidade_id: null,
});

export const adminAuditLogFixture: AdminAuditLog = Object.freeze({
  id: "00000000-0000-4000-8000-000000000011",
  criado_em: "2026-12-08T12:00:30.000Z",
  acao: "alterar_usuario",
  entidade: "usuario",
  entidade_id: "00000000-0000-4000-8000-000000000002",
  resultado: "sucesso",
  ator: actor,
  dados_anteriores: Object.freeze({ status: "ativo" }),
  dados_novos: Object.freeze({ telefone: "***0000" }),
});

export const adminIncidentFixture: AdminIncident = Object.freeze({
  id: "00000000-0000-4000-8000-000000000012",
  criado_em: "2026-12-08T11:55:00.000Z",
  atualizado_em: "2026-12-08T11:55:00.000Z",
  categoria: "network",
  severidade: "baixa",
  status: "resolvido",
  modulo: "consulta",
  mensagem_sanitizada: "Falha transitória de rede (fixture).",
  ocorrencias: 1,
  correlacao: "fixture-correlation-001",
});

export const governancePendingFixture: GovernancePendingItem = Object.freeze({
  id: "00000000-0000-4000-8000-000000000020",
  tipo: "ocorrencia",
  status: "pending",
  criado_em: "2026-12-08T10:00:00.000Z",
  atualizado_em: "2026-12-08T10:00:00.000Z",
  solicitante: Object.freeze({ id: "00000000-0000-4000-8000-000000000003", nome: "Conta sintética Guarda", matricula: "SINT-GRD-001", perfil: "guarda" }),
  idade_dias: 0,
  resumo: "Pendência sintética para teste de governança.",
  pode_decidir: true,
});

export const governancePendingDetailFixture: GovernancePendingDetail = Object.freeze({
  ...governancePendingFixture,
  justificativa: "Justificativa sintética para homologação.",
  dados_sanitizados: Object.freeze({ tipo: "fixture", prioridade: "normal" }),
  historico: Object.freeze([adminAuditLogFixture]),
});

export const adminSyncMetricsFixture: SyncMetrics = Object.freeze({
  estado: "operacional",
  pendentes: 1,
  conflitos: 0,
  taxa: 100,
  idade_p95_dias: 0.2,
  ultima_sincronizacao: "2026-12-08T12:00:00.000Z",
});

export const permissionReviewFixture: PermissionReview = Object.freeze({
  id: "00000000-0000-4000-8000-000000000030",
  usuario_id: "00000000-0000-4000-8000-000000000002",
  usuario_nome: "Conta sintética Supervisor",
  resultado: "mantido",
  justificativa: "Revisão sintética para validação do contrato.",
  revisado_em: "2026-12-08T12:00:00.000Z",
  revisado_por: actor,
});

export const adminLifecycleOverviewFixture: LifecycleOverview = Object.freeze({
  indicadores: Object.freeze({ politicas_pendentes: 0, base_legal_pendente: 0, exportacoes_ativas: 0, acessos_anexos_ultimos_50: 0 }),
  politicas: Object.freeze([]),
  exportacoes: Object.freeze([]),
  revisoes: Object.freeze([permissionReviewFixture]),
  expurgo: Object.freeze({ habilitado: false, mensagem: "Nenhuma exclusão automática está habilitada nesta fixture." }),
});

export type AdminGovernanceFixtureBundle = {
  summary: AdminSummary;
  health: AdminHealth;
  security: AdminSecurityMetrics;
  accessLog: AdminAccessLog;
  auditLog: AdminAuditLog;
  incident: AdminIncident;
  pending: GovernancePendingItem;
  pendingDetail: GovernancePendingDetail;
  sync: SyncMetrics;
  lifecycle: LifecycleOverview;
  permissionReview: PermissionReview;
};

export const adminGovernanceFixtureBundle: AdminGovernanceFixtureBundle = Object.freeze({
  summary: adminSummaryFixture,
  health: adminHealthFixture,
  security: adminSecurityMetricsFixture,
  accessLog: adminAccessLogFixture,
  auditLog: adminAuditLogFixture,
  incident: adminIncidentFixture,
  pending: governancePendingFixture,
  pendingDetail: governancePendingDetailFixture,
  sync: adminSyncMetricsFixture,
  lifecycle: adminLifecycleOverviewFixture,
  permissionReview: permissionReviewFixture,
});

// Alias explícito para manter o nome usado no plano sem expor dados reais.
export const adminLifecycleFixture = adminLifecycleOverviewFixture;
