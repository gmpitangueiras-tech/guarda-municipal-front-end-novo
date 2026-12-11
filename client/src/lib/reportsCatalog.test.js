import assert from "node:assert/strict";
import test from "node:test";
import { CATALOGO_RELATORIOS, GRUPOS_RELATORIOS, obterRelatorioCatalogo, relatorioPodeExportar, resumoRelatorio } from "./reportsCatalog.ts";

const resultado = {
  periodo: { data_inicio: "2026-12-01", data_fim: "2026-12-06" },
  ocorrencias: {
    total_cadastradas: 4,
    media_cadastros_por_dia: 0.7,
    taxa_sincronizacao_pct: 75,
    por_tipo: [{ rotulo: "Furto", total: 4, percentual: 100 }],
    evolucao_mensal: [{ mes: "2026-12", total: 4 }],
  },
  comparacao_periodo_anterior: { variacao_pct: 25 },
  duracao_atendimento: { total_iniciados: 2, validas: 2, media_min: 12.5, mediana_min: 10 },
  cancelamentos: { no_periodo: 1, sem_data_na_coorte_criada: 0 },
  retificacoes: { pendentes_por_solicitacao: 1, aplicadas_por_evento: 2, rejeitadas_por_decisao: 0 },
  abordagens: {
    pessoas: { total: 3, por_fase: [{ rotulo: "Abordagem", total: 3 }], por_status: [] },
    veiculos: { total: 2, por_fase: [{ rotulo: "Averiguação", total: 2 }], por_status: [] },
  },
};

test("mantém os 13 relatórios do catálogo legado nos quatro grupos", () => {
  assert.equal(CATALOGO_RELATORIOS.length, 13);
  assert.deepEqual(CATALOGO_RELATORIOS.map((item) => item.id), [
    "executivo", "tendencias", "atendimento", "por-tipo", "por-local", "cancelamentos", "retificacoes", "detalhado", "mapa", "desempenho", "abordagens-geral", "abordagens-veiculos", "abordagens-pessoas",
  ]);
  assert.deepEqual(GRUPOS_RELATORIOS.map((grupo) => grupo.id), ["visao", "ocorrencias", "equipe", "abordagens"]);
});

test("só permite exportação para relatórios alimentados pelo agregado autorizado", () => {
  assert.equal(relatorioPodeExportar("executivo"), true);
  assert.equal(relatorioPodeExportar("por-tipo"), true);
  assert.equal(relatorioPodeExportar("detalhado"), false);
  assert.equal(relatorioPodeExportar("mapa"), false);
  assert.equal(obterRelatorioCatalogo("inexistente"), null);
});

test("mapeia resumo sem inserir identificadores individuais", () => {
  const resumo = resumoRelatorio("abordagens-geral", resultado);
  assert.equal(resumo.linhas[0][1], "3");
  assert.equal(resumo.linhas[1][1], "2");
  assert.match(resumo.observacao, /RPC agregado/);

  const indisponivel = resumoRelatorio("desempenho", resultado);
  assert.match(indisponivel.observacao, /não retorna autor/);
});
