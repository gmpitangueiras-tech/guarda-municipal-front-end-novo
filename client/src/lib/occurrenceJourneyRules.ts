import {
  evaluateJourneyStep,
  visibleSteps,
  type OccurrenceAnswerKey,
  type OccurrenceAnswers,
  type OccurrenceMode,
  type OccurrenceStepId,
} from "./occurrenceJourneyContracts.ts";

export type OccurrencePendingField = {
  key: string;
  label: string;
  blocking: boolean;
  reason: string;
};

export type OccurrenceModeSwitchResult = {
  mode: OccurrenceMode;
  answers: OccurrenceAnswers;
  removedKeys: OccurrenceAnswerKey[];
  requiresConfirmation: boolean;
  warning: string | null;
};

export type OccurrenceDecisionSuggestion = {
  value: string;
  label: string;
  reason: string;
  requiresConfirmation: true;
};

const COMMON_KEYS: OccurrenceAnswerKey[] = [
  "tipo_atendimento", "tipo_ocorrencia", "gravidade", "relato", "inicio", "fim", "local", "bairro", "referencia",
  "tem_envolvidos", "envolvidos", "tem_veiculo", "veiculos", "providencia", "responsavel_id", "apoio_id", "anexos",
];

const COMPLETE_ONLY_KEYS: OccurrenceAnswerKey[] = ["tem_objetos_ou_danos", "objetos_ou_danos", "tem_encaminhamento", "encaminhamento", "orgao_encaminhado"];

const textValue = (answers: OccurrenceAnswers, key: OccurrenceAnswerKey): string => typeof answers[key] === "string" ? String(answers[key]).trim() : "";
const hasValue = (answers: OccurrenceAnswers, key: OccurrenceAnswerKey): boolean => {
  const value = answers[key];
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "string") return value.trim().length > 0;
  return Boolean(value);
};

export function decisionSuggestions(answers: OccurrenceAnswers): OccurrenceDecisionSuggestion[] {
  const suggestions: OccurrenceDecisionSuggestion[] = [];
  if (answers.tem_veiculo === true || hasValue(answers, "veiculos")) {
    suggestions.push({ value: "acidente", label: "Acidente de trânsito", reason: "Você informou que há um veículo relacionado ao atendimento.", requiresConfirmation: true });
  }
  if (answers.tem_objetos_ou_danos === true || hasValue(answers, "objetos_ou_danos")) {
    suggestions.push({ value: "dano_ao_patrimonio", label: "Dano ao patrimônio", reason: "Você informou objeto ou dano relacionado ao fato.", requiresConfirmation: true });
  }
  return suggestions;
}

export function pendingFields(mode: OccurrenceMode, answers: OccurrenceAnswers): OccurrencePendingField[] {
  const fields: OccurrencePendingField[] = [];
  const add = (key: string, label: string, reason: string, blocking = true) => fields.push({ key, label, reason, blocking });

  if (!textValue(answers, "tipo_ocorrencia")) add("tipo_ocorrencia", "Natureza do atendimento", "Escolha a natureza que melhor descreve o fato.");
  if (!textValue(answers, "gravidade")) add("gravidade", "Gravidade", "Escolha a gravidade antes de finalizar.");
  if (textValue(answers, "relato").length < 10) add("relato", "Relato dos fatos", "Descreva o que foi informado, observado e realizado.");
  if (!textValue(answers, "inicio")) add("inicio", "Início do atendimento", "Informe quando o atendimento começou.");
  if (!textValue(answers, "local")) add("local", "Local do fato", "Informe onde o fato aconteceu.");
  if (!textValue(answers, "providencia")) add("providencia", "Providência tomada", "Registre o que foi feito pela equipe.");
  if (!textValue(answers, "responsavel_id")) add("responsavel_id", "GM responsável", "Escolha quem foi o GM responsável.");
  if (!textValue(answers, "apoio_id")) add("apoio_id", "GM de apoio", "Escolha um GM de apoio diferente do responsável.");
  if (mode === "completo" && !textValue(answers, "fim")) add("fim", "Encerramento", "Informe quando o atendimento terminou.");

  if (answers.tem_envolvidos === true && !hasValue(answers, "envolvidos")) {
    add("envolvidos", "Pessoas envolvidas", "Identifique as pessoas e informe o papel de cada uma.");
  }
  if (answers.tem_encaminhamento === true && !textValue(answers, "encaminhamento") && !textValue(answers, "orgao_encaminhado")) {
    add("encaminhamento", "Encaminhamento", "Informe para onde a pessoa foi encaminhada ou qual órgão foi acionado.");
  }
  return fields;
}

export function finalizationBlockers(mode: OccurrenceMode, answers: OccurrenceAnswers): OccurrencePendingField[] {
  return pendingFields(mode, answers).filter((field) => field.blocking);
}

export function canFinalize(mode: OccurrenceMode, answers: OccurrenceAnswers): boolean {
  return finalizationBlockers(mode, answers).length === 0;
}

export function visibleStepIds(mode: OccurrenceMode, answers: OccurrenceAnswers): OccurrenceStepId[] {
  return visibleSteps(mode, answers).map((step) => step.id);
}

export function canContinueFromStep(mode: OccurrenceMode, stepId: OccurrenceStepId, answers: OccurrenceAnswers): boolean {
  return evaluateJourneyStep(mode, stepId, answers).canContinue;
}

export function switchOccurrenceMode(
  fromMode: OccurrenceMode,
  toMode: OccurrenceMode,
  answers: OccurrenceAnswers,
  hasSavedDraft: boolean,
): OccurrenceModeSwitchResult {
  if (fromMode === toMode) {
    return { mode: toMode, answers: { ...answers }, removedKeys: [], requiresConfirmation: false, warning: null };
  }

  if (toMode === "completo") {
    return {
      mode: toMode,
      answers: { ...answers },
      removedKeys: [],
      requiresConfirmation: hasSavedDraft || Object.keys(answers).length > 0,
      warning: hasSavedDraft ? "O rascunho será mantido e ganhará as perguntas do boletim completo." : "As respostas já preenchidas serão reaproveitadas no boletim completo.",
    };
  }

  const removedKeys = COMPLETE_ONLY_KEYS.filter((key) => key in answers);
  const nextAnswers = { ...answers };
  for (const key of removedKeys) delete nextAnswers[key];
  return {
    mode: toMode,
    answers: nextAnswers,
    removedKeys,
    requiresConfirmation: hasSavedDraft || removedKeys.length > 0,
    warning: removedKeys.length > 0
      ? "O boletim rápido não usa os detalhes de objetos, danos e encaminhamentos. Revise essas informações antes de continuar."
      : hasSavedDraft ? "O rascunho será mantido no modo rápido." : null,
  };
}

export function shouldOfferCompleteConversion(answers: OccurrenceAnswers): boolean {
  return answers.tem_envolvidos === true
    || answers.tem_veiculo === true
    || answers.tem_objetos_ou_danos === true
    || answers.tem_encaminhamento === true
    || hasValue(answers, "envolvidos")
    || hasValue(answers, "veiculos")
    || hasValue(answers, "objetos_ou_danos")
    || hasValue(answers, "encaminhamento");
}

export function commonAnswerKeys(): OccurrenceAnswerKey[] {
  return [...COMMON_KEYS];
}
