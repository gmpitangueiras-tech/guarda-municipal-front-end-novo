export const FUSO_RELATORIOS = "America/Sao_Paulo" as const;
export const VERSAO_RELATORIOS = "gm-relatorios-1" as const;

export const OPCOES_TIPO_OCORRENCIA_RELATORIO = [
  { valor: "furto", rotulo: "Furto" },
  { valor: "roubo", rotulo: "Roubo" },
  { valor: "vandalismo", rotulo: "Vandalismo" },
  { valor: "dano_ao_patrimonio", rotulo: "Dano ao patrimônio" },
  { valor: "ameaca", rotulo: "Ameaça" },
  { valor: "lesao_corporal", rotulo: "Lesão corporal" },
  { valor: "perturbacao", rotulo: "Perturbação" },
  { valor: "acidente", rotulo: "Acidente" },
  { valor: "incendio", rotulo: "Incêndio" },
  { valor: "desaparecimento", rotulo: "Desaparecimento" },
  { valor: "atendimento_social", rotulo: "Atendimento social" },
  { valor: "flagrante", rotulo: "Flagrante" },
  { valor: "outro", rotulo: "Outro" },
] as const;

export type TipoOcorrenciaRelatorio = (typeof OPCOES_TIPO_OCORRENCIA_RELATORIO)[number]["valor"];

export type FiltroRelatorios = {
  dataInicio: string;
  dataFim: string;
  tipoOcorrencia?: TipoOcorrenciaRelatorio | null;
};

export type FiltroRelatoriosValidado = {
  dataInicio: string;
  dataFim: string;
  tipoOcorrencia: TipoOcorrenciaRelatorio | null;
  dias: number;
};

export type ContagemPorCodigo<C extends string = string> = { codigo: C; total: number };
export type SerieMensal = { mes: string; total: number };
export type CategoriaOcorrenciaRelatorio =
  | TipoOcorrenciaRelatorio
  | "outras_categorias"
  | "nao_classificado";
export type StatusOcorrenciaRelatorio =
  | "draft"
  | "pending_sync"
  | "synced"
  | "cancelled"
  | "pending_rectification"
  | "rectified"
  | "rectification_rejected"
  | "nao_classificado";
export type SituacaoOcorrenciaRelatorio =
  | "em_atendimento"
  | "encerrada"
  | "encerrada_sem_horario"
  | "cancelada"
  | "inconsistente"
  | "nao_classificado";
export type DocumentoOcorrenciaRelatorio =
  | "em_redacao"
  | "incompleto"
  | "concluido"
  | "retificando"
  | "retificado"
  | "nao_classificado";
export type SincroniaOcorrenciaRelatorio =
  | "falha_sincronia"
  | "reconhecido"
  | "aguardando_reconhecimento"
  | "nao_classificado";
export type StatusAbordagemRelatorio =
  | "ativa"
  | "encerrada"
  | "finalizada"
  | "cancelada"
  | "nao_classificado";
export type FaseAbordagemRelatorio =
  | "abordagem"
  | "averiguacao"
  | "encaminhamento"
  | "finalizacao"
  | "nao_classificado";

export type DistribuicaoTipoOcorrencia = {
  categoria: CategoriaOcorrenciaRelatorio;
  rotulo: string;
  total: number;
  percentual: number | null;
};

export type ResultadoRelatorios = {
  versao: typeof VERSAO_RELATORIOS;
  gerado_em: string;
  periodo: {
    data_inicio: string;
    data_fim: string;
    fuso: typeof FUSO_RELATORIOS;
    dias: number;
    tipo_ocorrencia: TipoOcorrenciaRelatorio | null;
  };
  escopo: "corporacao" | "autoria_propria";
  ocorrencias: {
    total_cadastradas: number;
    media_cadastros_por_dia: number;
    sincronizacao_concluida: number;
    aguardando_reconhecimento: number;
    falhas_sincronizacao: number;
    taxa_sincronizacao_pct: number | null;
    status_atual: ContagemPorCodigo<StatusOcorrenciaRelatorio>[];
    situacao: ContagemPorCodigo<SituacaoOcorrenciaRelatorio>[];
    documento: ContagemPorCodigo<DocumentoOcorrenciaRelatorio>[];
    sincronia: ContagemPorCodigo<SincroniaOcorrenciaRelatorio>[];
    por_tipo: DistribuicaoTipoOcorrencia[];
    evolucao_mensal: SerieMensal[];
    localidade: {
      disponivel: false;
      motivo: string;
      com_bairro: number;
      sem_bairro: number;
    };
  };
  comparacao_periodo_anterior: {
    data_inicio: string;
    data_fim: string;
    total_anterior: number;
    diferenca_absoluta: number;
    variacao_pct: number | null;
  };
  duracao_atendimento: {
    data_base: "data_hora_inicio";
    total_iniciados: number;
    validas: number;
    sem_duracao_valida: number;
    cobertura_pct: number | null;
    media_min: number | null;
    mediana_min: number | null;
  };
  cancelamentos: {
    data_base: "cancelado_em";
    no_periodo: number;
    sem_data_na_coorte_criada: number;
  };
  retificacoes: {
    pendentes_por_solicitacao: number;
    aplicadas_por_evento: number;
    rejeitadas_por_decisao: number;
    sem_data_na_coorte_criada: number;
  };
  abordagens: {
    pessoas: ResultadoAbordagens;
    veiculos: ResultadoAbordagens;
  };
};

export type ResultadoAbordagens = {
  total: number;
  excluidas_do_total_por_esta_ativa: number;
  por_status: ContagemPorCodigo<StatusAbordagemRelatorio>[];
  por_fase: Array<ContagemPorCodigo<FaseAbordagemRelatorio> & { rotulo: string }>;
  evolucao_mensal: SerieMensal[];
};

export class ErroValidacaoFiltroRelatorios extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErroValidacaoFiltroRelatorios";
  }
}

export class RespostaRelatoriosInvalidaError extends Error {
  constructor() {
    super("A resposta dos relatórios está inválida. Atualize a página e tente novamente.");
    this.name = "RespostaRelatoriosInvalidaError";
  }
}

const CODIGOS_TIPO = OPCOES_TIPO_OCORRENCIA_RELATORIO.map(({ valor }) => valor) as TipoOcorrenciaRelatorio[];
const CODIGOS_STATUS_OCORRENCIA = [
  "draft", "pending_sync", "synced", "cancelled", "pending_rectification", "rectified",
  "rectification_rejected", "nao_classificado",
] as const;
const CODIGOS_SITUACAO = [
  "em_atendimento", "encerrada", "encerrada_sem_horario", "cancelada", "inconsistente", "nao_classificado",
] as const;
const CODIGOS_DOCUMENTO = [
  "em_redacao", "incompleto", "concluido", "retificando", "retificado", "nao_classificado",
] as const;
const CODIGOS_SINCRONIA = [
  "falha_sincronia", "reconhecido", "aguardando_reconhecimento", "nao_classificado",
] as const;
const CODIGOS_STATUS_ABORDAGEM = ["ativa", "encerrada", "finalizada", "cancelada", "nao_classificado"] as const;
const CODIGOS_FASE_ABORDAGEM = ["abordagem", "averiguacao", "encaminhamento", "finalizacao", "nao_classificado"] as const;
const CODIGOS_CATEGORIA = [
  "furto", "roubo", "vandalismo", "dano_ao_patrimonio", "ameaca", "lesao_corporal", "perturbacao",
  "acidente", "incendio", "desaparecimento", "atendimento_social", "flagrante", "outro",
  "outras_categorias", "nao_classificado",
] as const;

const ROTULOS_CATEGORIA: Record<CategoriaOcorrenciaRelatorio, string> = {
  furto: "Furto",
  roubo: "Roubo",
  vandalismo: "Vandalismo",
  dano_ao_patrimonio: "Dano ao patrimônio",
  ameaca: "Ameaça",
  lesao_corporal: "Lesão corporal",
  perturbacao: "Perturbação",
  acidente: "Acidente",
  incendio: "Incêndio",
  desaparecimento: "Desaparecimento",
  atendimento_social: "Atendimento social",
  flagrante: "Flagrante",
  outro: "Outro",
  outras_categorias: "Outras categorias (menos de 5 cada)",
  nao_classificado: "Não classificado",
};

const ROTULOS_FASE: Record<FaseAbordagemRelatorio, string> = {
  abordagem: "Abordagem",
  averiguacao: "Averiguação",
  encaminhamento: "Encaminhamento",
  finalizacao: "Finalização",
  nao_classificado: "Não classificado",
};

const MOTIVO_LOCALIDADE =
  "A lista de bairros/localidades permitidos ainda precisa ser validada; nenhum valor livre é retornado.";

function falharResposta(): never {
  throw new RespostaRelatoriosInvalidaError();
}

function objeto(valor: unknown): Record<string, unknown> {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return falharResposta();
  return valor as Record<string, unknown>;
}

function texto(valor: unknown, maximo: number): string {
  if (typeof valor !== "string" || valor.length === 0 || valor.length > maximo) return falharResposta();
  return valor;
}

function inteiroNaoNegativo(valor: unknown): number {
  if (typeof valor !== "number" || !Number.isSafeInteger(valor) || valor < 0) return falharResposta();
  return valor;
}

function decimalNaoNegativo(valor: unknown): number {
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor < 0) return falharResposta();
  return valor;
}

function decimalOpcional(valor: unknown, minimo = 0, maximo = Number.POSITIVE_INFINITY): number | null {
  if (valor === null) return null;
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor < minimo || valor > maximo) {
    return falharResposta();
  }
  return valor;
}

function enumero<const Valores extends readonly string[]>(
  valor: unknown,
  valores: Valores,
): Valores[number] {
  if (typeof valor !== "string" || !(valores as readonly string[]).includes(valor)) return falharResposta();
  return valor as Valores[number];
}

function somarContagens(linhas: readonly { total: number }[]): number {
  let total = 0;
  for (const linha of linhas) {
    total += linha.total;
    if (!Number.isSafeInteger(total)) return falharResposta();
  }
  return total;
}

function exigirSoma(linhas: readonly { total: number }[], esperado: number): void {
  if (somarContagens(linhas) !== esperado) falharResposta();
}

function lerContagens<const Valores extends readonly string[]>(
  valor: unknown,
  codigos: Valores,
): Array<ContagemPorCodigo<Valores[number]>> {
  if (!Array.isArray(valor) || valor.length > 100) return falharResposta();
  const vistos = new Set<string>();
  return valor.map((item) => {
    const linha = objeto(item);
    const codigo = enumero(linha.codigo, codigos);
    if (vistos.has(codigo)) return falharResposta();
    vistos.add(codigo);
    return { codigo, total: inteiroNaoNegativo(linha.total) };
  });
}

function lerSerieMensal(valor: unknown): SerieMensal[] {
  if (!Array.isArray(valor) || valor.length > 13) return falharResposta();
  const vistos = new Set<string>();
  return valor.map((item) => {
    const linha = objeto(item);
    const mes = texto(linha.mes, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes) || vistos.has(mes)) return falharResposta();
    vistos.add(mes);
    return { mes, total: inteiroNaoNegativo(linha.total) };
  });
}

function dataCivilValida(valor: unknown): valor is string {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const instante = Date.parse(`${valor}T00:00:00.000Z`);
  return Number.isFinite(instante) && new Date(instante).toISOString().slice(0, 10) === valor;
}

function milissegundosData(valor: string): number {
  return Date.parse(`${valor}T00:00:00.000Z`);
}

function hojeEmSaoPaulo(agora: Date): string {
  if (!(agora instanceof Date) || !Number.isFinite(agora.getTime())) {
    throw new ErroValidacaoFiltroRelatorios("A data atual não pôde ser determinada.");
  }
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: FUSO_RELATORIOS,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(agora);
  const obter = (tipo: string) => partes.find((parte) => parte.type === tipo)?.value ?? "";
  return `${obter("year")}-${obter("month")}-${obter("day")}`;
}

export function periodoRelatoriosPadrao(agora: Date = new Date()): Pick<FiltroRelatorios, "dataInicio" | "dataFim"> {
  const hoje = hojeEmSaoPaulo(agora);
  return { dataInicio: `${hoje.slice(0, 8)}01`, dataFim: hoje };
}

export function validarFiltroRelatorios(
  filtro: FiltroRelatorios,
  agora: Date = new Date(),
): FiltroRelatoriosValidado {
  if (!filtro || typeof filtro !== "object") {
    throw new ErroValidacaoFiltroRelatorios("Informe um período para os relatórios.");
  }
  const dataInicio = filtro.dataInicio;
  const dataFim = filtro.dataFim;
  if (!dataCivilValida(dataInicio) || !dataCivilValida(dataFim)) {
    throw new ErroValidacaoFiltroRelatorios("Informe datas válidas no formato AAAA-MM-DD.");
  }
  if (dataInicio < "1900-01-01" || dataFim < "1900-01-01") {
    throw new ErroValidacaoFiltroRelatorios("As datas do relatório devem ser iguais ou posteriores a 1900-01-01.");
  }
  if (dataInicio > dataFim) {
    throw new ErroValidacaoFiltroRelatorios("A data inicial não pode ser posterior à data final.");
  }
  if (dataFim > hojeEmSaoPaulo(agora)) {
    throw new ErroValidacaoFiltroRelatorios("A data final não pode estar no futuro.");
  }
  const dias = (milissegundosData(dataFim) - milissegundosData(dataInicio)) / 86_400_000 + 1;
  if (!Number.isInteger(dias) || dias < 1 || dias > 366) {
    throw new ErroValidacaoFiltroRelatorios("O período máximo permitido é de 366 dias.");
  }
  const tipoOcorrencia = filtro.tipoOcorrencia ?? null;
  if (tipoOcorrencia !== null && !CODIGOS_TIPO.includes(tipoOcorrencia)) {
    throw new ErroValidacaoFiltroRelatorios("Tipo de ocorrência não permitido.");
  }
  return { dataInicio, dataFim, tipoOcorrencia, dias };
}

export function normalizarRelatorios(
  resposta: unknown,
  filtro: FiltroRelatorios,
  agora: Date = new Date(),
): ResultadoRelatorios {
  const filtroValidado = validarFiltroRelatorios(filtro, agora);
  const raiz = objeto(resposta);
  if (texto(raiz.versao, 40) !== VERSAO_RELATORIOS) return falharResposta();
  const geradoEm = texto(raiz.gerado_em, 80);
  if (!Number.isFinite(Date.parse(geradoEm))) return falharResposta();

  const periodoBruto = objeto(raiz.periodo);
  const periodoInicio = texto(periodoBruto.data_inicio, 10);
  const periodoFim = texto(periodoBruto.data_fim, 10);
  const periodoTipo = periodoBruto.tipo_ocorrencia === null
    ? null
    : enumero(periodoBruto.tipo_ocorrencia, CODIGOS_TIPO);
  const dias = inteiroNaoNegativo(periodoBruto.dias);
  if (
    periodoInicio !== filtroValidado.dataInicio ||
    periodoFim !== filtroValidado.dataFim ||
    periodoTipo !== filtroValidado.tipoOcorrencia ||
    periodoBruto.fuso !== FUSO_RELATORIOS ||
    dias !== filtroValidado.dias
  ) return falharResposta();

  const escopo = enumero(raiz.escopo, ["corporacao", "autoria_propria"] as const);
  const ocorrenciasBruto = objeto(raiz.ocorrencias);
  const totalOcorrencias = inteiroNaoNegativo(ocorrenciasBruto.total_cadastradas);
  const statusAtual = lerContagens(ocorrenciasBruto.status_atual, CODIGOS_STATUS_OCORRENCIA);
  const situacao = lerContagens(ocorrenciasBruto.situacao, CODIGOS_SITUACAO);
  const documento = lerContagens(ocorrenciasBruto.documento, CODIGOS_DOCUMENTO);
  const sincronia = lerContagens(ocorrenciasBruto.sincronia, CODIGOS_SINCRONIA);
  exigirSoma(statusAtual, totalOcorrencias);
  exigirSoma(situacao, totalOcorrencias);
  exigirSoma(documento, totalOcorrencias);
  exigirSoma(sincronia, totalOcorrencias);

  const porTipoBruto = ocorrenciasBruto.por_tipo;
  if (!Array.isArray(porTipoBruto) || porTipoBruto.length > 15) return falharResposta();
  const porTipo: DistribuicaoTipoOcorrencia[] = porTipoBruto.map((item) => {
    const linha = objeto(item);
    const categoria = enumero(linha.categoria, CODIGOS_CATEGORIA);
    const rotulo = texto(linha.rotulo, 100);
    if (rotulo !== ROTULOS_CATEGORIA[categoria]) return falharResposta();
    return {
      categoria,
      rotulo,
      total: inteiroNaoNegativo(linha.total),
      percentual: decimalOpcional(linha.percentual, 0, 100),
    };
  });
  exigirSoma(porTipo, totalOcorrencias);
  const evolucaoOcorrencias = lerSerieMensal(ocorrenciasBruto.evolucao_mensal);
  exigirSoma(evolucaoOcorrencias, totalOcorrencias);

  const sincronizacaoConcluida = inteiroNaoNegativo(ocorrenciasBruto.sincronizacao_concluida);
  const aguardandoReconhecimento = inteiroNaoNegativo(ocorrenciasBruto.aguardando_reconhecimento);
  const falhasSincronizacao = inteiroNaoNegativo(ocorrenciasBruto.falhas_sincronizacao);
  const quantidadePorSincronia = (codigo: SincroniaOcorrenciaRelatorio) =>
    sincronia.find((item) => item.codigo === codigo)?.total ?? 0;
  if (
    sincronizacaoConcluida !== quantidadePorSincronia("reconhecido") ||
    aguardandoReconhecimento !== quantidadePorSincronia("aguardando_reconhecimento") ||
    falhasSincronizacao !== quantidadePorSincronia("falha_sincronia")
  ) return falharResposta();
  const taxaSincronizacao = decimalOpcional(ocorrenciasBruto.taxa_sincronizacao_pct, 0, 100);
  if ((totalOcorrencias === 0) !== (taxaSincronizacao === null)) return falharResposta();

  const localidadeBruta = objeto(ocorrenciasBruto.localidade);
  const comBairro = inteiroNaoNegativo(localidadeBruta.com_bairro);
  const semBairro = inteiroNaoNegativo(localidadeBruta.sem_bairro);
  if (
    localidadeBruta.disponivel !== false ||
    localidadeBruta.motivo !== MOTIVO_LOCALIDADE ||
    comBairro + semBairro !== totalOcorrencias
  ) return falharResposta();

  const comparacaoBruta = objeto(raiz.comparacao_periodo_anterior);
  const inicioAnterior = texto(comparacaoBruta.data_inicio, 10);
  const fimAnterior = texto(comparacaoBruta.data_fim, 10);
  if (!dataCivilValida(inicioAnterior) || !dataCivilValida(fimAnterior)) return falharResposta();
  const deslocamentoAnterior = filtroValidado.dias * 86_400_000;
  const inicioAnteriorEsperado = new Date(milissegundosData(filtroValidado.dataInicio) - deslocamentoAnterior)
    .toISOString().slice(0, 10);
  const fimAnteriorEsperado = new Date(milissegundosData(filtroValidado.dataFim) - deslocamentoAnterior)
    .toISOString().slice(0, 10);
  const totalAnterior = inteiroNaoNegativo(comparacaoBruta.total_anterior);
  const diferencaAbsoluta = comparacaoBruta.diferenca_absoluta;
  if (
    inicioAnterior !== inicioAnteriorEsperado ||
    fimAnterior !== fimAnteriorEsperado ||
    !Number.isSafeInteger(diferencaAbsoluta) ||
    diferencaAbsoluta !== totalOcorrencias - totalAnterior
  ) return falharResposta();
  const variacaoPct = decimalOpcional(comparacaoBruta.variacao_pct, Number.NEGATIVE_INFINITY);
  if ((totalAnterior === 0) !== (variacaoPct === null)) return falharResposta();

  const duracaoBruta = objeto(raiz.duracao_atendimento);
  const totalIniciados = inteiroNaoNegativo(duracaoBruta.total_iniciados);
  const duracoesValidas = inteiroNaoNegativo(duracaoBruta.validas);
  const semDuracaoValida = inteiroNaoNegativo(duracaoBruta.sem_duracao_valida);
  const coberturaPct = decimalOpcional(duracaoBruta.cobertura_pct, 0, 100);
  const mediaMin = decimalOpcional(duracaoBruta.media_min);
  const medianaMin = decimalOpcional(duracaoBruta.mediana_min);
  if (
    duracaoBruta.data_base !== "data_hora_inicio" ||
    duracoesValidas + semDuracaoValida !== totalIniciados ||
    ((totalIniciados === 0) !== (coberturaPct === null)) ||
    (duracoesValidas === 0
      ? mediaMin !== null || medianaMin !== null
      : mediaMin === null || medianaMin === null)
  ) return falharResposta();

  const cancelamentosBruto = objeto(raiz.cancelamentos);
  if (cancelamentosBruto.data_base !== "cancelado_em") return falharResposta();
  const cancelamentos = {
    data_base: "cancelado_em" as const,
    no_periodo: inteiroNaoNegativo(cancelamentosBruto.no_periodo),
    sem_data_na_coorte_criada: inteiroNaoNegativo(cancelamentosBruto.sem_data_na_coorte_criada),
  };

  const retificacoesBruto = objeto(raiz.retificacoes);
  const retificacoes = {
    pendentes_por_solicitacao: inteiroNaoNegativo(retificacoesBruto.pendentes_por_solicitacao),
    aplicadas_por_evento: inteiroNaoNegativo(retificacoesBruto.aplicadas_por_evento),
    rejeitadas_por_decisao: inteiroNaoNegativo(retificacoesBruto.rejeitadas_por_decisao),
    sem_data_na_coorte_criada: inteiroNaoNegativo(retificacoesBruto.sem_data_na_coorte_criada),
  };

  const lerAbordagens = (valor: unknown): ResultadoAbordagens => {
    const bruto = objeto(valor);
    const total = inteiroNaoNegativo(bruto.total);
    const excluidas = inteiroNaoNegativo(bruto.excluidas_do_total_por_esta_ativa);
    const porStatus = lerContagens(bruto.por_status, CODIGOS_STATUS_ABORDAGEM);
    const porFaseBruto = bruto.por_fase;
    if (!Array.isArray(porFaseBruto) || porFaseBruto.length > CODIGOS_FASE_ABORDAGEM.length) {
      return falharResposta();
    }
    const porFase = porFaseBruto.map((item) => {
      const linha = objeto(item);
      const codigo = enumero(linha.codigo, CODIGOS_FASE_ABORDAGEM);
      const rotulo = texto(linha.rotulo, 80);
      if (rotulo !== ROTULOS_FASE[codigo]) return falharResposta();
      return { codigo, rotulo, total: inteiroNaoNegativo(linha.total) };
    });
    const evolucaoMensal = lerSerieMensal(bruto.evolucao_mensal);
    exigirSoma(porStatus, total);
    exigirSoma(porFase, total);
    exigirSoma(evolucaoMensal, total);
    return {
      total,
      excluidas_do_total_por_esta_ativa: excluidas,
      por_status: porStatus,
      por_fase: porFase,
      evolucao_mensal: evolucaoMensal,
    };
  };

  const abordagensBruto = objeto(raiz.abordagens);
  const respostaNormalizada: ResultadoRelatorios = {
    versao: VERSAO_RELATORIOS,
    gerado_em: geradoEm,
    periodo: {
      data_inicio: filtroValidado.dataInicio,
      data_fim: filtroValidado.dataFim,
      fuso: FUSO_RELATORIOS,
      dias,
      tipo_ocorrencia: filtroValidado.tipoOcorrencia,
    },
    escopo,
    ocorrencias: {
      total_cadastradas: totalOcorrencias,
      media_cadastros_por_dia: decimalNaoNegativo(ocorrenciasBruto.media_cadastros_por_dia),
      sincronizacao_concluida: sincronizacaoConcluida,
      aguardando_reconhecimento: aguardandoReconhecimento,
      falhas_sincronizacao: falhasSincronizacao,
      taxa_sincronizacao_pct: taxaSincronizacao,
      status_atual: statusAtual,
      situacao,
      documento,
      sincronia,
      por_tipo: porTipo,
      evolucao_mensal: evolucaoOcorrencias,
      localidade: {
        disponivel: false,
        motivo: MOTIVO_LOCALIDADE,
        com_bairro: comBairro,
        sem_bairro: semBairro,
      },
    },
    comparacao_periodo_anterior: {
      data_inicio: inicioAnterior,
      data_fim: fimAnterior,
      total_anterior: totalAnterior,
      diferenca_absoluta: diferencaAbsoluta as number,
      variacao_pct: variacaoPct,
    },
    duracao_atendimento: {
      data_base: "data_hora_inicio",
      total_iniciados: totalIniciados,
      validas: duracoesValidas,
      sem_duracao_valida: semDuracaoValida,
      cobertura_pct: coberturaPct,
      media_min: mediaMin,
      mediana_min: medianaMin,
    },
    cancelamentos,
    retificacoes,
    abordagens: {
      pessoas: lerAbordagens(abordagensBruto.pessoas),
      veiculos: lerAbordagens(abordagensBruto.veiculos),
    },
  };

  return respostaNormalizada;
}
