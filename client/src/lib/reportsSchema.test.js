import assert from "node:assert/strict";
import test from "node:test";
import {
  ErroValidacaoFiltroRelatorios,
  normalizarRelatorios,
  RespostaRelatoriosInvalidaError,
  validarFiltroRelatorios,
} from "./reportsSchema.ts";
import { carregarRelatoriosViaRpc, ErroConsultaRelatorios } from "./reportsRpc.ts";

const agora = new Date("2026-12-06T12:00:00.000Z");
const filtro = { dataInicio: "2026-12-01", dataFim: "2026-12-06", tipoOcorrencia: null };

function respostaVaziaValida() {
  return {
    versao: "gm-relatorios-1",
    gerado_em: "2026-12-06T12:00:00.000Z",
    periodo: {
      data_inicio: filtro.dataInicio,
      data_fim: filtro.dataFim,
      fuso: "America/Sao_Paulo",
      dias: 6,
      tipo_ocorrencia: null,
    },
    escopo: "corporacao",
    ocorrencias: {
      total_cadastradas: 0,
      media_cadastros_por_dia: 0,
      sincronizacao_concluida: 0,
      aguardando_reconhecimento: 0,
      falhas_sincronizacao: 0,
      taxa_sincronizacao_pct: null,
      status_atual: [],
      situacao: [],
      documento: [],
      sincronia: [],
      por_tipo: [],
      evolucao_mensal: [{ mes: "2026-12", total: 0 }],
      localidade: {
        disponivel: false,
        motivo: "A lista de bairros/localidades permitidos ainda precisa ser validada; nenhum valor livre é retornado.",
        com_bairro: 0,
        sem_bairro: 0,
      },
    },
    comparacao_periodo_anterior: {
      data_inicio: "2026-11-25",
      data_fim: "2026-11-30",
      total_anterior: 0,
      diferenca_absoluta: 0,
      variacao_pct: null,
    },
    duracao_atendimento: {
      data_base: "data_hora_inicio",
      total_iniciados: 0,
      validas: 0,
      sem_duracao_valida: 0,
      cobertura_pct: null,
      media_min: null,
      mediana_min: null,
    },
    cancelamentos: {
      data_base: "cancelado_em",
      no_periodo: 0,
      sem_data_na_coorte_criada: 0,
    },
    retificacoes: {
      pendentes_por_solicitacao: 0,
      aplicadas_por_evento: 0,
      rejeitadas_por_decisao: 0,
      sem_data_na_coorte_criada: 0,
    },
    abordagens: {
      pessoas: {
        total: 0,
        excluidas_do_total_por_esta_ativa: 0,
        por_status: [],
        por_fase: [],
        evolucao_mensal: [{ mes: "2026-12", total: 0 }],
      },
      veiculos: {
        total: 0,
        excluidas_do_total_por_esta_ativa: 0,
        por_status: [],
        por_fase: [],
        evolucao_mensal: [{ mes: "2026-12", total: 0 }],
      },
    },
  };
}

test("aceita e normaliza resposta vazia válida sem transformar ausência de amostra em erro", () => {
  const entrada = respostaVaziaValida();
  const resultado = normalizarRelatorios(entrada, filtro, agora);

  assert.equal(resultado.ocorrencias.total_cadastradas, 0);
  assert.equal(resultado.ocorrencias.taxa_sincronizacao_pct, null);
  assert.equal(resultado.duracao_atendimento.cobertura_pct, null);
  assert.equal(resultado.duracao_atendimento.media_min, null);
  assert.equal(resultado.duracao_atendimento.mediana_min, null);
  assert.equal(resultado.abordagens.pessoas.total, 0);
  assert.notEqual(resultado, entrada);
});

test("usa o primeiro dia do mês corrente em America/Sao_Paulo como período padrão", async () => {
  const { periodoRelatoriosPadrao } = await import("./reportsSchema.ts");
  assert.deepEqual(periodoRelatoriosPadrao(agora), {
    dataInicio: "2026-12-01",
    dataFim: "2026-12-06",
  });
});

test("rejeita datas civis inválidas, invertidas, futuras e períodos acima de 366 dias", () => {
  const inválidos = [
    { dataInicio: "2026-02-30", dataFim: "2026-03-01" },
    { dataInicio: "2026-12-07", dataFim: "2026-12-06" },
    { dataInicio: "2026-12-06", dataFim: "2026-12-07" },
    { dataInicio: "2025-12-05", dataFim: "2026-12-06" },
  ];

  for (const caso of inválidos) {
    assert.throws(() => validarFiltroRelatorios(caso, agora), ErroValidacaoFiltroRelatorios);
  }
});

test("rejeita tipo de ocorrência fora da lista permitida", () => {
  assert.throws(
    () => validarFiltroRelatorios({ ...filtro, tipoOcorrencia: "texto_livre" }, agora),
    ErroValidacaoFiltroRelatorios,
  );
});

test("rejeita resposta desconhecida, versão divergente e campos obrigatórios ausentes", () => {
  assert.throws(() => normalizarRelatorios(null, filtro, agora), RespostaRelatoriosInvalidaError);

  const versãoErrada = respostaVaziaValida();
  versãoErrada.versao = "gm-relatorios-2";
  assert.throws(() => normalizarRelatorios(versãoErrada, filtro, agora), RespostaRelatoriosInvalidaError);

  const chaveAusente = respostaVaziaValida();
  delete chaveAusente.ocorrencias.sincronia;
  assert.throws(() => normalizarRelatorios(chaveAusente, filtro, agora), RespostaRelatoriosInvalidaError);
});

test("rejeita inconsistência entre total e distribuições", () => {
  const payload = respostaVaziaValida();
  payload.ocorrencias.total_cadastradas = 1;
  payload.ocorrencias.media_cadastros_por_dia = 0.2;
  payload.ocorrencias.status_atual = [{ codigo: "synced", total: 1 }];

  assert.throws(() => normalizarRelatorios(payload, filtro, agora), RespostaRelatoriosInvalidaError);
});

test("exige média e mediana juntas quando há durações válidas e ambas nulas sem amostra", () => {
  const semAmostraParcial = respostaVaziaValida();
  semAmostraParcial.duracao_atendimento.total_iniciados = 1;
  semAmostraParcial.duracao_atendimento.sem_duracao_valida = 1;
  semAmostraParcial.duracao_atendimento.cobertura_pct = 0;
  semAmostraParcial.duracao_atendimento.mediana_min = 2;
  assert.throws(() => normalizarRelatorios(semAmostraParcial, filtro, agora), RespostaRelatoriosInvalidaError);

  const amostraParcial = respostaVaziaValida();
  amostraParcial.duracao_atendimento.total_iniciados = 1;
  amostraParcial.duracao_atendimento.validas = 1;
  amostraParcial.duracao_atendimento.cobertura_pct = 100;
  amostraParcial.duracao_atendimento.media_min = 2;
  assert.throws(() => normalizarRelatorios(amostraParcial, filtro, agora), RespostaRelatoriosInvalidaError);
});

test("normaliza um resultado não vazio com as dimensões e denominadores coerentes", () => {
  const payload = respostaVaziaValida();
  payload.ocorrencias.total_cadastradas = 5;
  payload.ocorrencias.media_cadastros_por_dia = 0.8;
  payload.ocorrencias.sincronizacao_concluida = 3;
  payload.ocorrencias.aguardando_reconhecimento = 1;
  payload.ocorrencias.falhas_sincronizacao = 1;
  payload.ocorrencias.taxa_sincronizacao_pct = 60;
  payload.ocorrencias.status_atual = [{ codigo: "synced", total: 5 }];
  payload.ocorrencias.situacao = [{ codigo: "encerrada", total: 5 }];
  payload.ocorrencias.documento = [{ codigo: "concluido", total: 5 }];
  payload.ocorrencias.sincronia = [
    { codigo: "reconhecido", total: 3 },
    { codigo: "aguardando_reconhecimento", total: 1 },
    { codigo: "falha_sincronia", total: 1 },
  ];
  payload.ocorrencias.por_tipo = [{ categoria: "furto", rotulo: "Furto", total: 5, percentual: 100 }];
  payload.ocorrencias.evolucao_mensal = [{ mes: "2026-12", total: 5 }];
  payload.ocorrencias.localidade.com_bairro = 3;
  payload.ocorrencias.localidade.sem_bairro = 2;
  payload.comparacao_periodo_anterior.total_anterior = 2;
  payload.comparacao_periodo_anterior.diferenca_absoluta = 3;
  payload.comparacao_periodo_anterior.variacao_pct = 150;
  payload.duracao_atendimento.total_iniciados = 2;
  payload.duracao_atendimento.validas = 1;
  payload.duracao_atendimento.sem_duracao_valida = 1;
  payload.duracao_atendimento.cobertura_pct = 50;
  payload.duracao_atendimento.media_min = 20;
  payload.duracao_atendimento.mediana_min = 20;
  payload.cancelamentos.no_periodo = 1;
  payload.retificacoes.aplicadas_por_evento = 1;
  payload.abordagens.pessoas.total = 1;
  payload.abordagens.pessoas.excluidas_do_total_por_esta_ativa = 2;
  payload.abordagens.pessoas.por_status = [{ codigo: "ativa", total: 1 }];
  payload.abordagens.pessoas.por_fase = [{ codigo: "abordagem", rotulo: "Abordagem", total: 1 }];
  payload.abordagens.pessoas.evolucao_mensal = [{ mes: "2026-12", total: 1 }];
  payload.abordagens.veiculos.total = 2;
  payload.abordagens.veiculos.por_status = [{ codigo: "encerrada", total: 2 }];
  payload.abordagens.veiculos.por_fase = [{ codigo: "averiguacao", rotulo: "Averiguação", total: 2 }];
  payload.abordagens.veiculos.evolucao_mensal = [{ mes: "2026-12", total: 2 }];

  const resultado = normalizarRelatorios(payload, filtro, agora);
  assert.equal(resultado.ocorrencias.total_cadastradas, 5);
  assert.equal(resultado.ocorrencias.sincronizacao_concluida, 3);
  assert.equal(resultado.duracao_atendimento.validas, 1);
  assert.equal(resultado.abordagens.pessoas.excluidas_do_total_por_esta_ativa, 2);
  assert.equal(resultado.abordagens.veiculos.total, 2);
});

test("a fronteira chama apenas a RPC aprovada e envia somente os três filtros autorizados", async () => {
  let chamada;
  const resultado = await carregarRelatoriosViaRpc(filtro, async (nome, argumentos) => {
    chamada = { nome, argumentos };
    return { data: respostaVaziaValida(), error: null };
  }, agora);

  assert.equal(chamada.nome, "gm_relatorios_agregados");
  assert.deepEqual(Object.keys(chamada.argumentos).sort(), ["p_data_fim", "p_data_inicio", "p_tipo_ocorrencia"]);
  assert.deepEqual(chamada.argumentos, {
    p_data_inicio: filtro.dataInicio,
    p_data_fim: filtro.dataFim,
    p_tipo_ocorrencia: null,
  });
  assert.equal(resultado.ocorrencias.total_cadastradas, 0);
});

test("não chama a RPC se a validação do filtro falhar", async () => {
  let quantidadeChamadas = 0;
  await assert.rejects(
    carregarRelatoriosViaRpc({ dataInicio: "2026-02-30", dataFim: "2026-03-01" }, async () => {
      quantidadeChamadas += 1;
      return { data: respostaVaziaValida(), error: null };
    }, agora),
    ErroValidacaoFiltroRelatorios,
  );
  assert.equal(quantidadeChamadas, 0);
});

test("mapeia negação de autorização e RPC ausente como erros, nunca como totais zerados", async () => {
  const casos = [
    ["42501", "não tem permissão"],
    ["PGRST202", "ainda não está disponível"],
  ];
  for (const [codigo, mensagem] of casos) {
    await assert.rejects(
      carregarRelatoriosViaRpc(filtro, async () => ({ data: null, error: { code: codigo } }), agora),
      (erro) => erro instanceof ErroConsultaRelatorios && erro.codigo === codigo && erro.message.includes(mensagem),
    );
  }
});

test("erro genérico ou payload RPC inválido continua distinto de resposta vazia", async () => {
  await assert.rejects(
    carregarRelatoriosViaRpc(filtro, async () => ({ data: null, error: { code: "08006" } }), agora),
    (erro) => erro instanceof ErroConsultaRelatorios && erro.codigo === "08006",
  );
  await assert.rejects(
    carregarRelatoriosViaRpc(filtro, async () => ({ data: null, error: null }), agora),
    RespostaRelatoriosInvalidaError,
  );
});
