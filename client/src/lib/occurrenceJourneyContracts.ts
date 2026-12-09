export type OccurrenceMode = "rapido" | "completo";
export type OccurrenceJourneyStatus = "rascunho" | "pronto_para_revisao" | "finalizado" | "cancelado" | "retificado";

export type OccurrenceStepId =
  | "triagem"
  | "natureza"
  | "relato_curto"
  | "quando"
  | "onde"
  | "envolvidos"
  | "detalhar_envolvidos"
  | "veiculos"
  | "objetos_danos"
  | "providencias"
  | "encaminhamento"
  | "equipe"
  | "anexos"
  | "revisao";

export type OccurrenceAnswerKey =
  | "tipo_atendimento"
  | "tipo_ocorrencia"
  | "gravidade"
  | "relato"
  | "inicio"
  | "fim"
  | "local"
  | "bairro"
  | "referencia"
  | "tem_envolvidos"
  | "envolvidos"
  | "tem_veiculo"
  | "veiculos"
  | "tem_objetos_ou_danos"
  | "objetos_ou_danos"
  | "providencia"
  | "tem_encaminhamento"
  | "encaminhamento"
  | "orgao_encaminhado"
  | "responsavel_id"
  | "apoio_id"
  | "anexos";

export type OccurrenceAnswers = Partial<Record<OccurrenceAnswerKey, unknown>>;

export type OccurrenceStepKind = "choice" | "text" | "datetime" | "people" | "vehicles" | "attachments" | "review";

export type OccurrenceStep = {
  id: OccurrenceStepId;
  mode: OccurrenceMode;
  kind: OccurrenceStepKind;
  question: string;
  help?: string;
  answerKey?: OccurrenceAnswerKey;
  required: boolean;
  persistFields: string[];
  visibleWhen?: (answers: OccurrenceAnswers) => boolean;
};

export type OccurrenceJourneyContext = {
  mode: OccurrenceMode;
  occurrenceId: string | null;
  currentStep: OccurrenceStepId;
  answers: OccurrenceAnswers;
  status: OccurrenceJourneyStatus;
  version: number;
  idempotencyKey: string;
  createdAt: string | null;
  updatedAt: string | null;
  finishedAt: string | null;
};

export type OccurrenceDraftStartResult = {
  occurrenceId: string;
  mode: OccurrenceMode;
  status: "created" | "replayed";
};

export type OccurrenceJourneyStepResult = {
  stepId: OccurrenceStepId;
  nextStepId: OccurrenceStepId | null;
  visibleStepIds: OccurrenceStepId[];
  canContinue: boolean;
  errors: Partial<Record<OccurrenceAnswerKey, string>>;
};

const alwaysVisible = () => true;
const hasValue = (answers: OccurrenceAnswers, key: OccurrenceAnswerKey): boolean => {
  const value = answers[key];
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "string") return value.trim().length > 0;
  return Boolean(value);
};

const hasPeople = (answers: OccurrenceAnswers): boolean => answers.tem_envolvidos === true || hasValue(answers, "envolvidos");
const hasVehicle = (answers: OccurrenceAnswers): boolean => answers.tem_veiculo === true || hasValue(answers, "veiculos");
const hasObjectsOrDamage = (answers: OccurrenceAnswers): boolean => answers.tem_objetos_ou_danos === true || hasValue(answers, "objetos_ou_danos");
const hasReferral = (answers: OccurrenceAnswers): boolean => answers.tem_encaminhamento === true || hasValue(answers, "encaminhamento");

const COMMON_STEPS: OccurrenceStep[] = [
  {
    id: "triagem",
    mode: "rapido",
    kind: "choice",
    question: "O que aconteceu?",
    help: "Comece pelo que você encontrou ou pelo que foi informado à equipe.",
    answerKey: "tipo_atendimento",
    required: true,
    persistFields: ["forma_solicitacao"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "natureza",
    mode: "rapido",
    kind: "choice",
    question: "Como você descreveria este atendimento?",
    help: "Escolha a natureza que melhor representa o fato. A confirmação continua sendo sua.",
    answerKey: "tipo_ocorrencia",
    required: true,
    persistFields: ["tipo_ocorrencia", "gravidade"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "relato_curto",
    mode: "rapido",
    kind: "text",
    question: "O que aconteceu, em poucas palavras?",
    help: "Registre somente o que foi informado, observado ou realizado.",
    answerKey: "relato",
    required: true,
    persistFields: ["observacoes"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "quando",
    mode: "rapido",
    kind: "datetime",
    question: "Quando esse atendimento começou?",
    answerKey: "inicio",
    required: true,
    persistFields: ["data_hora_inicio"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "onde",
    mode: "rapido",
    kind: "text",
    question: "Onde isso aconteceu?",
    help: "Informe o endereço ou uma referência que ajude a localizar o fato.",
    answerKey: "local",
    required: true,
    persistFields: ["local_ocorrencia", "bairro_ocorrencia", "referencia"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "envolvidos",
    mode: "rapido",
    kind: "choice",
    question: "Havia alguma pessoa envolvida?",
    answerKey: "tem_envolvidos",
    required: true,
    persistFields: ["envolvidos"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "veiculos",
    mode: "rapido",
    kind: "vehicles",
    question: "Havia algum veículo relacionado ao atendimento?",
    answerKey: "veiculos",
    required: false,
    persistFields: ["veiculos"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "providencias",
    mode: "rapido",
    kind: "text",
    question: "O que foi feito pela equipe?",
    answerKey: "providencia",
    required: true,
    persistFields: ["providencia"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "equipe",
    mode: "rapido",
    kind: "choice",
    question: "Quem foi o GM responsável e quem deu apoio?",
    help: "O apoio é obrigatório e precisa ser diferente do responsável.",
    answerKey: "apoio_id",
    required: true,
    persistFields: ["responsavel_id", "apoio_id"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "anexos",
    mode: "rapido",
    kind: "attachments",
    question: "Você quer anexar alguma foto, áudio ou documento?",
    help: "Os anexos são opcionais e permanecem privados.",
    answerKey: "anexos",
    required: false,
    persistFields: ["anexos"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "revisao",
    mode: "rapido",
    kind: "review",
    question: "Está tudo certo para finalizar este boletim?",
    required: true,
    persistFields: [],
    visibleWhen: alwaysVisible,
  },
];

const COMPLETE_STEPS: OccurrenceStep[] = [
  {
    id: "triagem",
    mode: "completo",
    kind: "choice",
    question: "O que aconteceu?",
    help: "Comece pelo fato principal do atendimento.",
    answerKey: "tipo_atendimento",
    required: true,
    persistFields: ["forma_solicitacao"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "natureza",
    mode: "completo",
    kind: "choice",
    question: "Qual natureza melhor descreve o fato?",
    help: "Escolha uma opção e confirme a gravidade antes de continuar.",
    answerKey: "tipo_ocorrencia",
    required: true,
    persistFields: ["tipo_ocorrencia", "gravidade"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "quando",
    mode: "completo",
    kind: "datetime",
    question: "Quando o atendimento começou e terminou?",
    answerKey: "inicio",
    required: true,
    persistFields: ["data_hora_inicio", "data_hora_encerramento"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "onde",
    mode: "completo",
    kind: "text",
    question: "Onde o fato aconteceu?",
    help: "Informe endereço, bairro e uma referência quando houver.",
    answerKey: "local",
    required: true,
    persistFields: ["local_ocorrencia", "bairro_ocorrencia", "referencia", "latitude", "longitude"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "relato_curto",
    mode: "completo",
    kind: "text",
    question: "Conte, em ordem, o que foi informado, observado e realizado.",
    answerKey: "relato",
    required: true,
    persistFields: ["observacoes"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "envolvidos",
    mode: "completo",
    kind: "choice",
    question: "Quem estava envolvido no fato?",
    answerKey: "tem_envolvidos",
    required: true,
    persistFields: ["envolvidos"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "detalhar_envolvidos",
    mode: "completo",
    kind: "people",
    question: "Qual é o papel e a identificação de cada pessoa?",
    help: "Diferencie vítima, autor, testemunha, solicitante ou outro papel.",
    answerKey: "envolvidos",
    required: true,
    persistFields: ["envolvidos"],
    visibleWhen: hasPeople,
  },
  {
    id: "veiculos",
    mode: "completo",
    kind: "vehicles",
    question: "Havia algum veículo relacionado ao fato?",
    answerKey: "veiculos",
    required: false,
    persistFields: ["veiculos"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "objetos_danos",
    mode: "completo",
    kind: "text",
    question: "Houve objeto, dano ou apreensão para registrar?",
    answerKey: "objetos_ou_danos",
    required: false,
    persistFields: ["objetos_ou_danos"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "providencias",
    mode: "completo",
    kind: "text",
    question: "Quais providências foram tomadas?",
    answerKey: "providencia",
    required: true,
    persistFields: ["providencia"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "encaminhamento",
    mode: "completo",
    kind: "text",
    question: "Alguém foi encaminhado ou outro órgão foi acionado?",
    answerKey: "encaminhamento",
    required: false,
    persistFields: ["encaminhamento", "orgao_encaminhado"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "equipe",
    mode: "completo",
    kind: "choice",
    question: "Quem foi o GM responsável e quem deu apoio?",
    help: "O apoio é obrigatório e precisa ser diferente do responsável.",
    answerKey: "apoio_id",
    required: true,
    persistFields: ["responsavel_id", "apoio_id"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "anexos",
    mode: "completo",
    kind: "attachments",
    question: "Você quer anexar alguma foto, áudio ou documento?",
    help: "Os anexos são opcionais e permanecem privados.",
    answerKey: "anexos",
    required: false,
    persistFields: ["anexos"],
    visibleWhen: alwaysVisible,
  },
  {
    id: "revisao",
    mode: "completo",
    kind: "review",
    question: "Confira o boletim antes de finalizar.",
    required: true,
    persistFields: [],
    visibleWhen: alwaysVisible,
  },
];

export function stepsForMode(mode: OccurrenceMode): OccurrenceStep[] {
  return (mode === "rapido" ? COMMON_STEPS : COMPLETE_STEPS).map((step) => ({ ...step }));
}

export function visibleSteps(mode: OccurrenceMode, answers: OccurrenceAnswers): OccurrenceStep[] {
  return stepsForMode(mode).filter((step) => (step.visibleWhen ?? alwaysVisible)(answers));
}

export function nextVisibleStep(mode: OccurrenceMode, currentStep: OccurrenceStepId, answers: OccurrenceAnswers): OccurrenceStepId | null {
  const steps = visibleSteps(mode, answers);
  const index = steps.findIndex((step) => step.id === currentStep);
  return index >= 0 && index + 1 < steps.length ? steps[index + 1].id : null;
}

export function previousVisibleStep(mode: OccurrenceMode, currentStep: OccurrenceStepId, answers: OccurrenceAnswers): OccurrenceStepId | null {
  const steps = visibleSteps(mode, answers);
  const index = steps.findIndex((step) => step.id === currentStep);
  return index > 0 ? steps[index - 1].id : null;
}

export function validateJourneyStep(step: OccurrenceStep, answers: OccurrenceAnswers): Partial<Record<OccurrenceAnswerKey, string>> {
  if (step.id === "objetos_danos" && typeof answers.tem_objetos_ou_danos !== "boolean") return { tem_objetos_ou_danos: "Responda se há objeto, dano ou apreensão para registrar." };
  if (step.id === "encaminhamento" && typeof answers.tem_encaminhamento !== "boolean") return { tem_encaminhamento: "Responda se houve encaminhamento ou acionamento de outro órgão." };
  if (!step.required || !step.answerKey) return {};
  if (step.id === "revisao") return {};
  if (step.id === "envolvidos" && answers.tem_envolvidos === false) return {};
  if (step.id === "veiculos" || step.id === "objetos_danos" || step.id === "encaminhamento" || step.id === "anexos") return {};
  if (!hasValue(answers, step.answerKey)) return { [step.answerKey]: "Responda esta pergunta antes de continuar." };
  if (step.id === "relato_curto" && String(answers.relato ?? "").trim().length < 10) {
    return { relato: "Descreva o fato com pelo menos 10 caracteres." };
  }
  if (step.id === "equipe" && !hasValue(answers, "responsavel_id")) {
    return { responsavel_id: "Escolha o GM responsável pelo atendimento." };
  }
  return {};
}

export function evaluateJourneyStep(mode: OccurrenceMode, stepId: OccurrenceStepId, answers: OccurrenceAnswers): OccurrenceJourneyStepResult {
  const steps = visibleSteps(mode, answers);
  const step = steps.find((item) => item.id === stepId);
  if (!step) {
    return { stepId, nextStepId: null, visibleStepIds: steps.map((item) => item.id), canContinue: false, errors: {} };
  }
  const errors = validateJourneyStep(step, answers);
  return {
    stepId,
    nextStepId: Object.keys(errors).length ? step.id : nextVisibleStep(mode, step.id, answers),
    visibleStepIds: steps.map((item) => item.id),
    canContinue: Object.keys(errors).length === 0,
    errors,
  };
}

export function canStartDraft(mode: OccurrenceMode, answers: OccurrenceAnswers): boolean {
  return (mode === "rapido" || mode === "completo") && Boolean(String(answers.tipo_atendimento ?? "").trim() || String(answers.tipo_ocorrencia ?? "").trim());
}

export function shouldOfferCompleteConversion(answers: OccurrenceAnswers): boolean {
  return hasPeople(answers) || hasVehicle(answers) || hasObjectsOrDamage(answers) || hasReferral(answers);
}
