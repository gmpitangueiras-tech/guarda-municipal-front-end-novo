export const OCCURRENCE_JOURNEY_MODES = ["rapido", "completo"] as const;
export type OccurrenceJourneyMode = (typeof OCCURRENCE_JOURNEY_MODES)[number];

export const OCCURRENCE_JOURNEY_STEP_IDS = [
  "triagem",
  "natureza",
  "relato_curto",
  "quando",
  "onde",
  "envolvidos",
  "detalhar_envolvidos",
  "veiculos",
  "objetos_danos",
  "providencias",
  "encaminhamento",
  "equipe",
  "anexos",
  "revisao",
] as const;
export type OccurrenceJourneyStepId = (typeof OCCURRENCE_JOURNEY_STEP_IDS)[number];

export const OCCURRENCE_REQUEST_SOURCES = [
  "Via CCO",
  "Diretamente com a Guarda Municipal",
  "Diretamente com a ocorrência",
] as const;
export type OccurrenceRequestSource = (typeof OCCURRENCE_REQUEST_SOURCES)[number];

export const OCCURRENCE_SEVERITIES = ["baixa", "media", "alta", "critica"] as const;
export type OccurrenceSeverity = (typeof OCCURRENCE_SEVERITIES)[number];

export const OCCURRENCE_PERSON_ROLES = ["autor", "vitima", "testemunha", "solicitante", "outro"] as const;
export type OccurrencePersonRole = (typeof OCCURRENCE_PERSON_ROLES)[number];

/** Campos já permitidos pelo contrato JSON do backend. */
export type OccurrenceJourneyAnswers = {
  tipo_atendimento?: string | null;
  forma_solicitacao?: string | null;
  tipo_ocorrencia?: string | null;
  gravidade?: string | null;
  relato?: string | null;
  inicio?: string | null;
  fim?: string | null;
  local?: string | null;
  bairro?: string | null;
  referencia?: string | null;
  tem_envolvidos?: boolean | null;
  envolvidos?: readonly OccurrenceJourneyPerson[] | null;
  tem_veiculo?: boolean | null;
  veiculos?: readonly Readonly<Record<string, unknown>>[] | null;
  tem_objetos_ou_danos?: boolean | null;
  objetos_ou_danos?: readonly Readonly<Record<string, unknown>>[] | null;
  providencia?: string | null;
  tem_encaminhamento?: boolean | null;
  encaminhamento?: string | null;
  orgao_encaminhado?: string | null;
  responsavel_id?: string | null;
  apoio_id?: string | null;
  anexos?: readonly Readonly<Record<string, unknown>>[] | null;
};

export type OccurrenceJourneyPerson = {
  id?: string | null;
  tipo?: string | null;
  nome_completo?: string | null;
  cpf?: string | null;
  telefone?: string | null;
  observacoes?: string | null;
};

export type OccurrenceJourneyState = {
  mode: OccurrenceJourneyMode;
  currentStep: OccurrenceJourneyStepId;
  answers: OccurrenceJourneyAnswers;
};

export type OccurrenceJourneyIssueCode =
  | "payload_invalido"
  | "forma_solicitacao"
  | "tipo_ocorrencia"
  | "gravidade"
  | "local"
  | "relato"
  | "relato_minimo"
  | "inicio"
  | "inicio_formato"
  | "fim"
  | "fim_formato"
  | "fim_anterior_ao_inicio"
  | "responsavel_uuid"
  | "apoio_uuid"
  | "apoio_diferente"
  | "tipo_atendimento_sem_destino_normalizado"
  | "veiculos_sem_destino_normalizado"
  | "objetos_danos_sem_destino_normalizado"
  | "providencias_sem_destino_normalizado"
  | "anexos_pendentes_de_vinculo_privado"
  | "envolvidos_nao_suportados_no_bo_rapido"
  | "envolvidos"
  | "envolvidos_formato_invalido"
  | "envolvidos_limite"
  | "envolvido_formato"
  | "envolvido_campos_sem_destino_normalizado"
  | "envolvido_id"
  | "envolvido_tipo"
  | "envolvido_nome"
  | "envolvido_cpf"
  | "envolvido_telefone";

export type OccurrenceJourneyIssue = {
  code: OccurrenceJourneyIssueCode;
  stepId: OccurrenceJourneyStepId;
  message: string;
};

export type OccurrenceJourneyEvaluation = {
  /** Campos mínimos ou formatos inválidos; não substitui a validação do servidor. */
  missing: readonly OccurrenceJourneyIssue[];
  /** Respostas preservadas que ainda não podem ser finalizadas pelo contrato atual. */
  pending: readonly OccurrenceJourneyIssue[];
  requiresComplementation: boolean;
  canFinalize: boolean;
  /** A RPC permanece a autoridade para perfil ativo, permissões e prontidão definitiva. */
  serverRevalidationRequired: true;
};
