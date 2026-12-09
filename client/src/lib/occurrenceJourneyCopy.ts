import type { OccurrenceMode, OccurrenceStepId } from "./occurrenceJourneyContracts.ts";

export type OccurrenceCopyContext = {
  mode: OccurrenceMode;
  step: OccurrenceStepId;
};

const SUBJECT: Record<OccurrenceMode, string> = {
  rapido: "boletim rápido",
  completo: "boletim completo",
};

export function modeTitle(mode: OccurrenceMode): string {
  return mode === "rapido" ? "Boletim rápido" : "Boletim completo";
}

export function modeIntro(mode: OccurrenceMode): string {
  return mode === "rapido"
    ? "Vamos registrar o essencial agora. Se a situação pedir mais detalhes, você poderá continuar pelo boletim completo."
    : "Vamos organizar o atendimento por partes, mostrando somente as perguntas que fizerem sentido para este fato.";
}

export function questionForStep({ mode, step }: OccurrenceCopyContext): string {
  const questions: Partial<Record<OccurrenceStepId, string>> = {
    triagem: "O que aconteceu?",
    natureza: mode === "rapido" ? "Como você descreveria este atendimento?" : "Qual natureza melhor descreve o fato?",
    relato_curto: mode === "rapido" ? "O que aconteceu, em poucas palavras?" : "Conte, em ordem, o que foi informado, observado e realizado.",
    quando: "Quando esse atendimento começou?",
    onde: "Onde o fato aconteceu?",
    envolvidos: mode === "rapido" ? "Havia alguma pessoa envolvida?" : "Quem estava envolvido no fato?",
    detalhar_envolvidos: "Qual é o papel e a identificação de cada pessoa?",
    veiculos: "Havia algum veículo relacionado ao fato?",
    objetos_danos: "Houve objeto, dano ou apreensão para registrar?",
    providencias: "Quais providências foram tomadas?",
    encaminhamento: "Alguém foi encaminhado ou outro órgão foi acionado?",
    equipe: "Quem foi o GM responsável e quem deu apoio?",
    anexos: "Você quer anexar alguma foto, áudio ou documento?",
    revisao: "Está tudo certo para finalizar este boletim?",
  };
  return questions[step] ?? `Vamos completar o ${SUBJECT[mode]}.`;
}

export function draftSavedMessage(mode: OccurrenceMode): string {
  return `Seu ${SUBJECT[mode]} foi salvo como rascunho. Você pode continuar de onde parou.`;
}

export function pendingAnswerMessage(mode: OccurrenceMode): string {
  return mode === "rapido"
    ? "Ainda falta uma informação essencial para fechar o boletim rápido."
    : "Ainda falta uma informação essencial para fechar o boletim completo.";
}

export function completeConversionMessage(): string {
  return "Este atendimento tem detalhes que podem ser melhor registrados no boletim completo. Você pode continuar agora ou deixar para complementar depois.";
}

export function noAttachmentMessage(): string {
  return "Tudo bem seguir sem anexos. Se precisar, eles podem ser incluídos enquanto o rascunho estiver aberto.";
}
