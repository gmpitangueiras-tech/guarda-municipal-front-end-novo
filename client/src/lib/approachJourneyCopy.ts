import type { ApproachHistorySummary, JourneyContext } from "./approachJourneyContracts.ts";

export function identityQuestion(): string {
  return "Quem ou o que você está abordando?";
}

export function identityPlaceholder(): string {
  return "Digite nome, CPF, RG ou placa";
}

export function minimumQueryHint(): string {
  return "Digite pelo menos 3 caracteres para começar.";
}

export function confirmationQuestion(context: JourneyContext): string {
  return context === "pessoa" ? "É esta pessoa que você está abordando?" : "É este veículo que você está abordando?";
}

export function historyActionLabel(): string {
  return "Puxar a capivara completa";
}

export function historyActionDescription(context: JourneyContext): string {
  return context === "pessoa" ? "Consultar o histórico autorizado desta pessoa." : "Consultar o histórico autorizado deste veículo.";
}

export function newApproachQuestion(context: JourneyContext): string {
  return context === "pessoa" ? "Você deseja iniciar uma nova abordagem desta pessoa?" : "Você deseja iniciar uma nova abordagem deste veículo?";
}

export function noHistoryText(context: JourneyContext): string {
  return context === "pessoa" ? "Não encontramos nenhuma abordagem ou boletim de ocorrência anterior para esta pessoa." : "Não encontramos nenhuma abordagem ou boletim de ocorrência anterior para este veículo.";
}

export function historySummaryText(context: JourneyContext, summary: Pick<ApproachHistorySummary, "totals">): string {
  const subject = context === "pessoa" ? "esta pessoa" : "este veículo";
  const { abordagens, ocorrencias } = summary.totals;
  const approachText = `${abordagens} ${abordagens === 1 ? "abordagem" : "abordagens"}`;
  const occurrenceText = `${ocorrencias} ${ocorrencias === 1 ? "boletim de ocorrência" : "boletins de ocorrência"}`;
  if (abordagens > 0 && ocorrencias > 0) return `Encontramos informações anteriores para ${subject}. Há ${approachText} e ${occurrenceText} relacionados.`;
  if (abordagens > 0) return `Encontramos ${approachText} anterior${abordagens === 1 ? "" : "es"} para ${subject}.`;
  if (ocorrencias > 0) return `Encontramos ${occurrenceText} anterior${ocorrencias === 1 ? "" : "es"} para ${subject}.`;
  return noHistoryText(context);
}

export function questionForField(context: JourneyContext, field: string): string {
  const questions: Record<string, string> = context === "pessoa"
    ? { motivo: "Qual é o motivo da abordagem?", local: "Onde esta abordagem está acontecendo?", atendimento: "Como foi o atendimento?", providencia: "Qual providência foi tomada?", observacoes: "Há alguma observação importante?", apoio: "Quem é o GM de apoio?", anexos: "Você quer anexar alguma foto, áudio, vídeo ou documento?", finalizar: "Está tudo certo para finalizar esta abordagem?" }
    : { placa: "Qual é a placa do veículo?", veiculo: "Qual é a marca, o modelo e a cor?", condutor: "Quem está conduzindo o veículo?", motivo: "Qual é o motivo da abordagem?", local: "Onde esta abordagem está acontecendo?", atendimento: "Como foi o atendimento?", providencia: "Qual providência foi tomada?", observacoes: "Há alguma observação importante?", apoio: "Quem é o GM de apoio?", anexos: "Você quer anexar alguma foto, áudio, vídeo ou documento?", finalizar: "Está tudo certo para finalizar esta abordagem?" };
  return questions[field] ?? "Qual informação você quer registrar agora?";
}
