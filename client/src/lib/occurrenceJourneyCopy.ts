import type { OccurrenceJourneyIssueCode, OccurrenceJourneyMode, OccurrenceJourneyStepId } from "./occurrenceJourneyContracts.ts";

type StepCopy = {
  title: string;
  question: string;
  help: string;
  fields: Readonly<Record<string, string>>;
};

type JourneyCopy = {
  title: string;
  introduction: string;
  decision: {
    suggestionLabel: string;
    confirmationLabel: string;
    explanation: string;
  };
  reviewTitle: string;
  finalizationNotice: string;
  pendingNotice: string;
  modeChangeNotice: string;
  steps: Partial<Record<OccurrenceJourneyStepId, StepCopy>>;
};

/** A sugestão nunca é resposta persistida nem substitui a decisão do GM. */
export const OCCURRENCE_JOURNEY_COPY: Readonly<Record<OccurrenceJourneyMode, JourneyCopy>> = {
  rapido: {
    title: "BO Rápido",
    introduction: "Registre os dados operacionais essenciais do atendimento e confira o que ainda precisa de complementação.",
    decision: {
      suggestionLabel: "Sugestão para conferência do GM",
      confirmationLabel: "Tipo de ocorrência confirmado pelo GM",
      explanation: "Uma sugestão não define a natureza jurídica do fato. O GM deve confirmar ou escolher outra opção antes de registrar a decisão.",
    },
    reviewTitle: "Conferir BO Rápido",
    finalizationNotice: "A finalização depende dos requisitos mínimos e da validação do servidor. Dados sem destino normalizado permanecem no rascunho e bloqueiam a conclusão.",
    pendingNotice: "Esta informação foi preservada no rascunho. A conclusão ficará bloqueada até que exista um destino normalizado e autorizado para ela.",
    modeChangeNotice: "Trocar o modo para iniciar um novo BO limpa as respostas desta jornada. Para aproveitar este rascunho, use a conversão explícita para BO Completo.",
    steps: {
      triagem: {
        title: "Contexto do atendimento",
        question: "Como esta situação chegou à Guarda Municipal?",
        help: "Registre a origem do chamado. Não use esta resposta para presumir o enquadramento do fato.",
        fields: { forma_solicitacao: "Origem da solicitação", tipo_atendimento: "Tipo de atendimento" },
      },
      natureza: {
        title: "Tipo e gravidade da ocorrência",
        question: "Qual opção melhor descreve a ocorrência e sua gravidade?",
        help: "Confira a sugestão, se houver, e confirme a decisão como GM. O sistema não determina classificação jurídica.",
        fields: { tipo_ocorrencia: "Tipo de ocorrência confirmado pelo GM", gravidade: "Gravidade informada" },
      },
      relato_curto: {
        title: "Relato breve do fato",
        question: "O que aconteceu?",
        help: "Descreva o que foi informado, constatado e realizado. Não preencha lacunas com suposições.",
        fields: { relato: "Relato breve" },
      },
      quando: {
        title: "Data e horário",
        question: "Quando começou o atendimento?",
        help: "Informe o horário conhecido. O horário de encerramento é opcional no mínimo do BO Rápido.",
        fields: { inicio: "Início do atendimento", fim: "Encerramento (se conhecido)" },
      },
      onde: {
        title: "Local da ocorrência",
        question: "Onde aconteceu?",
        help: "Informe o endereço ou a referência mais útil para localizar a ocorrência.",
        fields: { local: "Local", bairro: "Bairro", referencia: "Ponto de referência" },
      },
      envolvidos: {
        title: "Pessoas relacionadas ao fato",
        question: "Há pessoas envolvidas?",
        help: "Se houver, a resposta será preservada para complementação. O contrato atual exige conversão para BO Completo para validar pessoas envolvidas.",
        fields: { tem_envolvidos: "Há pessoas envolvidas?", envolvidos: "Pessoas envolvidas" },
      },
      veiculos: {
        title: "Veículo relacionado à ocorrência",
        question: "Há veículo relacionado ao fato?",
        help: "Dados de veículo ficam preservados, mas ainda não podem ser vinculados a um destino normalizado para finalização.",
        fields: { tem_veiculo: "Há veículo relacionado?", veiculos: "Dados do veículo" },
      },
      providencias: {
        title: "Providência tomada",
        question: "O que foi feito pela equipe?",
        help: "Registre somente a providência efetivamente realizada. O contrato atual mantém esta resposta pendente de destino normalizado.",
        fields: { providencia: "Providência realizada" },
      },
      equipe: {
        title: "Equipe responsável",
        question: "Quais GMs participaram deste atendimento?",
        help: "Informe um GM responsável e um GM de apoio diferente. A validação de perfil ativo é feita pelo servidor.",
        fields: { responsavel_id: "GM responsável", apoio_id: "GM de apoio" },
      },
      anexos: {
        title: "Arquivos relacionados ao atendimento",
        question: "Há arquivo privado para anexar?",
        help: "Os anexos só podem ser finalizados depois de vinculados ao armazenamento privado autorizado.",
        fields: { anexos: "Anexos privados" },
      },
      revisao: {
        title: "Revisão do BO Rápido",
        question: "Confira o resumo e as pendências antes de solicitar a finalização.",
        help: "A aprovação final depende da validação da RPC; esta revisão não substitui as regras do servidor.",
        fields: {},
      },
    },
  },
  completo: {
    title: "BO Completo",
    introduction: "Registre o fato em sequência, detalhe as pessoas relacionadas e revise as informações antes de concluir.",
    decision: {
      suggestionLabel: "Sugestão para conferência do GM",
      confirmationLabel: "Tipo de ocorrência confirmado pelo GM",
      explanation: "A ferramenta pode apresentar uma sugestão, mas não determina a natureza jurídica do fato. A decisão final pertence ao GM.",
    },
    reviewTitle: "Conferir BO Completo",
    finalizationNotice: "A finalização exige relato detalhado, início e encerramento coerentes, equipe válida e todos os dados com destino normalizado.",
    pendingNotice: "O dado continua preservado no rascunho. Não será descartado nem tratado como concluído enquanto não houver destino normalizado e autorizado.",
    modeChangeNotice: "Trocar o modo para iniciar um novo BO limpa as respostas atuais. Use a conversão explícita para reaproveitar um rascunho Rápido.",
    steps: {
      triagem: {
        title: "Origem e contexto do atendimento",
        question: "Como a solicitação chegou e qual foi o contexto inicial?",
        help: "Registre a origem do chamado sem inferir uma classificação jurídica automática.",
        fields: { forma_solicitacao: "Origem da solicitação", tipo_atendimento: "Tipo de atendimento" },
      },
      natureza: {
        title: "Natureza informada da ocorrência",
        question: "Qual tipo e gravidade foram confirmados pelo GM?",
        help: "Separe a sugestão de qualquer decisão: somente a opção confirmada pelo GM deve ser registrada como tipo da ocorrência.",
        fields: { tipo_ocorrencia: "Tipo de ocorrência confirmado pelo GM", gravidade: "Gravidade informada" },
      },
      relato_curto: {
        title: "Descrição cronológica dos fatos",
        question: "O que aconteceu, em que ordem e o que foi observado pela equipe?",
        help: "Registre a sequência factual, distinguindo informação recebida, constatação e providência. Não acrescente suposições.",
        fields: { relato: "Descrição cronológica" },
      },
      quando: {
        title: "Início e encerramento",
        question: "Em que horário começou e terminou o atendimento?",
        help: "O encerramento não pode anteceder o início. Se o horário ainda não for conhecido, mantenha o rascunho e complete depois.",
        fields: { inicio: "Início", fim: "Encerramento" },
      },
      onde: {
        title: "Localização da ocorrência",
        question: "Em que local ocorreu o fato?",
        help: "Use endereço, bairro e referência para tornar o local identificável sem presumir dados ausentes.",
        fields: { local: "Local", bairro: "Bairro", referencia: "Ponto de referência" },
      },
      envolvidos: {
        title: "Presença de pessoas envolvidas",
        question: "Há pessoas relacionadas a esta ocorrência?",
        help: "Se sim, detalhe cada pessoa e seu papel na etapa seguinte. Não confunda pessoas envolvidas com a equipe da Guarda.",
        fields: { tem_envolvidos: "Há pessoas envolvidas?", envolvidos: "Pessoas relacionadas" },
      },
      detalhar_envolvidos: {
        title: "Dados de cada pessoa envolvida",
        question: "Quem são as pessoas e qual foi o papel de cada uma?",
        help: "Cadastre autor, vítima, testemunha, solicitante ou outro papel. Informe apenas dados conhecidos e permitidos.",
        fields: { envolvidos: "Pessoa, papel e dados de contato" },
      },
      veiculos: {
        title: "Veículo relacionado à ocorrência",
        question: "Qual veículo está relacionado ao fato?",
        help: "Não invente placa, marca ou condutor. Dados ainda sem destino normalizado ficam pendentes e impedem a finalização.",
        fields: { tem_veiculo: "Há veículo relacionado?", veiculos: "Dados do veículo" },
      },
      objetos_danos: {
        title: "Objetos, danos ou apreensões",
        question: "Houve objeto, dano ou apreensão a registrar?",
        help: "Descreva somente o que foi constatado. O conteúdo será mantido no rascunho enquanto não houver destino normalizado.",
        fields: { tem_objetos_ou_danos: "Há objeto, dano ou apreensão?", objetos_ou_danos: "Descrição do objeto ou dano" },
      },
      providencias: {
        title: "Providências realizadas",
        question: "Quais medidas foram efetivamente adotadas pela equipe?",
        help: "Diferencie providência realizada de encaminhamento apenas considerado. Dados sem destino normalizado continuam pendentes.",
        fields: { providencia: "Providências realizadas" },
      },
      encaminhamento: {
        title: "Encaminhamento a outro órgão",
        question: "Algum órgão foi acionado ou recebeu encaminhamento?",
        help: "Registre somente o encaminhamento ocorrido e o órgão informado. A resposta ainda precisa de destino normalizado para liberar a finalização.",
        fields: { tem_encaminhamento: "Houve encaminhamento?", encaminhamento: "Detalhe do encaminhamento", orgao_encaminhado: "Órgão acionado" },
      },
      equipe: {
        title: "GMs responsáveis pelo atendimento",
        question: "Quem foi o GM responsável e quem atuou como apoio?",
        help: "O GM de apoio é obrigatório, deve ser diferente do responsável e ter perfil permitido e ativo; o servidor confirma essas condições.",
        fields: { responsavel_id: "GM responsável", apoio_id: "GM de apoio" },
      },
      anexos: {
        title: "Anexos privados da ocorrência",
        question: "Há arquivos que precisam ser vinculados a esta ocorrência?",
        help: "Cada arquivo deve usar o armazenamento privado e ser vinculado antes da finalização. O anexo não substitui a descrição factual.",
        fields: { anexos: "Anexos privados" },
      },
      revisao: {
        title: "Revisão do BO Completo",
        question: "Revise o fato, as pessoas, as providências, a equipe e as pendências.",
        help: "A revisão mostra o que foi informado e o que ainda bloqueia a conclusão; a validação final permanece no servidor.",
        fields: {},
      },
    },
  },
};

const VALIDATION_MESSAGES: Readonly<Record<OccurrenceJourneyIssueCode, string>> = {
  payload_invalido: "As respostas não correspondem ao formato esperado. Revise os dados desta etapa.",
  forma_solicitacao: "Informe uma origem válida para a solicitação.",
  tipo_ocorrencia: "Confirme o tipo da ocorrência como GM.",
  gravidade: "Selecione uma gravidade válida.",
  local: "Informe o local da ocorrência.",
  relato: "Descreva o que aconteceu.",
  relato_minimo: "No BO Completo, descreva o fato com pelo menos 10 caracteres.",
  inicio: "Informe quando a ocorrência começou.",
  inicio_formato: "Confira a data e o horário de início.",
  fim: "Informe o horário de encerramento no BO Completo.",
  fim_formato: "Confira a data e o horário de encerramento.",
  fim_anterior_ao_inicio: "O encerramento não pode anteceder o início.",
  responsavel_uuid: "Selecione um GM responsável válido.",
  apoio_uuid: "Selecione um GM de apoio válido.",
  apoio_diferente: "O GM de apoio deve ser diferente do GM responsável.",
  tipo_atendimento_sem_destino_normalizado: "O tipo de atendimento foi preservado, mas ainda não possui destino normalizado para finalização.",
  veiculos_sem_destino_normalizado: "Os dados do veículo foram preservados, mas ainda não possuem destino normalizado para finalização.",
  objetos_danos_sem_destino_normalizado: "Os dados de objetos ou danos foram preservados, mas ainda não possuem destino normalizado para finalização.",
  providencias_sem_destino_normalizado: "As providências ou encaminhamentos foram preservados, mas ainda não possuem destino normalizado para finalização.",
  anexos_pendentes_de_vinculo_privado: "Os arquivos foram mantidos pendentes até o vínculo ao armazenamento privado da ocorrência.",
  envolvidos_nao_suportados_no_bo_rapido: "As pessoas relacionadas foram preservadas; converta o rascunho para BO Completo e complemente os dados antes de concluir.",
  envolvidos: "Cadastre pelo menos uma pessoa quando a resposta indicar pessoas envolvidas.",
  envolvidos_formato_invalido: "Revise a lista de pessoas envolvidas.",
  envolvidos_limite: "O limite de pessoas por BO foi excedido.",
  envolvido_formato: "Cada pessoa envolvida precisa estar registrada como um item válido.",
  envolvido_campos_sem_destino_normalizado: "Há dados da pessoa preservados que ainda não possuem destino normalizado.",
  envolvido_id: "Cada pessoa precisa de um identificador único válido.",
  envolvido_tipo: "Informe um papel válido para cada pessoa envolvida.",
  envolvido_nome: "Informe o nome da pessoa envolvida com até 255 caracteres.",
  envolvido_cpf: "O CPF da pessoa não pode exceder 14 caracteres.",
  envolvido_telefone: "O telefone da pessoa não pode exceder 20 caracteres.",
};

export function getOccurrenceJourneyCopy(mode: OccurrenceJourneyMode): JourneyCopy {
  return OCCURRENCE_JOURNEY_COPY[mode];
}

export function getOccurrenceJourneyIssueText(mode: OccurrenceJourneyMode, code: OccurrenceJourneyIssueCode): string {
  const modeCopy = OCCURRENCE_JOURNEY_COPY[mode];
  return modeCopy.steps["revisao"]?.help && code.includes("sem_destino")
    ? `${VALIDATION_MESSAGES[code]} ${modeCopy.pendingNotice}`
    : VALIDATION_MESSAGES[code];
}
