import { loadApproaches, type ApproachItem, type ApproachKind } from "@/lib/abordagens";
import {
  carregarPaginaOcorrencias,
  FILTRO_VAZIO,
  type FiltroOcorrencias,
  type OcorrenciaItem,
} from "@/lib/ocorrencias";

export type ConsultaTipo = "todos" | "ocorrencias" | "pessoas" | "veiculos";
export type ConsultaStatus = "todos" | "ativos" | "encerrados";

export type ConsultaFilters = {
  busca: string;
  tipo: ConsultaTipo;
  status: ConsultaStatus;
  de: string;
  ate: string;
};

export type ConsultaOccurrenceResult = { kind: "ocorrencia"; item: OcorrenciaItem };
export type ConsultaApproachResult = { kind: ApproachKind; item: ApproachItem };
export type ConsultaResult = ConsultaOccurrenceResult | ConsultaApproachResult;

export const CONSULTA_FILTERS_EMPTY: ConsultaFilters = {
  busca: "",
  tipo: "todos",
  status: "todos",
  de: "",
  ate: "",
};

function dateOnly(daysAgo: number): string {
  const value = new Date();
  value.setHours(0, 0, 0, 0);
  value.setDate(value.getDate() - daysAgo);
  return value.toISOString().slice(0, 10);
}

export function consultaFiltersDefault(): ConsultaFilters {
  return { ...CONSULTA_FILTERS_EMPTY, de: dateOnly(30), ate: dateOnly(0) };
}

function occurrenceFilter(filters: ConsultaFilters): FiltroOcorrencias {
  return {
    ...FILTRO_VAZIO,
    busca: filters.busca,
    de: filters.de,
    ate: filters.ate,
    situacao: filters.status === "ativos" ? ["em_atendimento"] : filters.status === "encerrados" ? ["encerrada", "encerrada_sem_horario", "cancelada"] : [],
  };
}

function approachKind(filters: ConsultaFilters): ApproachKind | null {
  if (filters.tipo === "pessoas") return "pessoas";
  if (filters.tipo === "veiculos") return "veiculos";
  return null;
}

export async function searchOperationalRecords(filters: ConsultaFilters): Promise<{ results: ConsultaResult[]; total: number }> {
  const shouldLoadOccurrences = filters.tipo === "todos" || filters.tipo === "ocorrencias";
  const selectedApproachKind = approachKind(filters);
  const shouldLoadApproaches = filters.tipo !== "ocorrencias";
  const occurrencePromise = shouldLoadOccurrences
    ? carregarPaginaOcorrencias(occurrenceFilter(filters), 0, "recentes")
    : Promise.resolve(null);
  const approachPromise = shouldLoadApproaches
    ? loadApproaches({
        busca: filters.busca,
        status: filters.status === "ativos" ? "ativa" : filters.status === "encerrados" ? "encerrada" : "",
        regularizacao: "",
        de: filters.de,
        ate: filters.ate,
        somenteAtivas: false,
      }, 0)
    : Promise.resolve(null);

  const [occurrences, approaches] = await Promise.all([occurrencePromise, approachPromise]);
  const results: ConsultaResult[] = [];
  if (occurrences && (filters.tipo === "todos" || filters.tipo === "ocorrencias")) {
    results.push(...occurrences.itens.map((item) => ({ kind: "ocorrencia" as const, item })));
  }
  if (approaches) {
    const items = selectedApproachKind ? approaches.items.filter((item) => item.kind === selectedApproachKind) : approaches.items;
    results.push(...items.map((item) => ({ kind: item.kind, item })));
  }
  results.sort((a, b) => {
    const dateA = a.kind === "ocorrencia" ? a.item.data_hora_inicio ?? a.item.criado_em : a.item.data_hora_inicio ?? a.item.criado_em;
    const dateB = b.kind === "ocorrencia" ? b.item.data_hora_inicio ?? b.item.criado_em : b.item.data_hora_inicio ?? b.item.criado_em;
    return Date.parse(dateB ?? "") - Date.parse(dateA ?? "");
  });
  return { results, total: (occurrences?.total ?? 0) + (selectedApproachKind ? approaches?.items.filter((item) => item.kind === selectedApproachKind).length ?? 0 : approaches?.total ?? 0) };
}
