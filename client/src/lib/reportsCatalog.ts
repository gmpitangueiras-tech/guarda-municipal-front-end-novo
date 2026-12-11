import {
  Activity,
  BarChart3,
  CarFront,
  Clock3,
  FileText,
  List,
  Map,
  MapPinned,
  RefreshCw,
  ShieldCheck,
  Tag,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ResultadoRelatorios } from "./reportsSchema";

export type GrupoRelatorio = "visao" | "ocorrencias" | "equipe" | "abordagens";
export type CorRelatorio = "azul" | "verde" | "vermelho" | "amarelo" | "roxo" | "cinza";

export type RelatorioCatalogo = {
  id: string;
  grupo: GrupoRelatorio;
  nome: string;
  descricao: string;
  icon: LucideIcon;
  cor: CorRelatorio;
  suportado: boolean;
  motivoIndisponivel?: string;
};

export const GRUPOS_RELATORIOS: Array<{ id: GrupoRelatorio; titulo: string; descricao: string }> = [
  { id: "visao", titulo: "Visão geral", descricao: "Indicadores agregados e padrões observados." },
  { id: "ocorrencias", titulo: "Ocorrências", descricao: "Distribuições, situação e eventos do período." },
  { id: "equipe", titulo: "Atividade da equipe", descricao: "Volume operacional sem ranking individual ou inferência de desempenho." },
  { id: "abordagens", titulo: "Abordagens", descricao: "Registros de pessoas e veículos, separados e sem vínculo presumido com BO." },
];

const motivoIndividual = "O contrato server-side atual não expõe registros individuais, nomes ou identificadores.";
const motivoLocal = "A localidade detalhada ainda não é retornada pelo contrato aprovado; apenas a cobertura agregada é exibida.";

export const CATALOGO_RELATORIOS: RelatorioCatalogo[] = [
  { id: "executivo", grupo: "visao", nome: "Resumo executivo", descricao: "Volume, situação, média diária e comparação com período equivalente", icon: BarChart3, cor: "azul", suportado: true },
  { id: "tendencias", grupo: "visao", nome: "Tendências observadas", descricao: "Distribuição histórica mensal observada, sem projeção de futuro", icon: Activity, cor: "verde", suportado: true },
  { id: "atendimento", grupo: "visao", nome: "Tempo de atendimento", descricao: "Tempos válidos entre início e encerramento registrados", icon: Clock3, cor: "amarelo", suportado: true },
  { id: "por-tipo", grupo: "ocorrencias", nome: "Ocorrências por tipo", descricao: "Contagens e situação por natureza registrada", icon: Tag, cor: "verde", suportado: true },
  { id: "por-local", grupo: "ocorrencias", nome: "Ocorrências por localidade", descricao: "Distribuição por bairro ou localidade informada", icon: MapPinned, cor: "vermelho", suportado: false, motivoIndisponivel: motivoLocal },
  { id: "cancelamentos", grupo: "ocorrencias", nome: "Cancelamentos", descricao: "Registros cancelados e eventos de cancelamento", icon: RefreshCw, cor: "vermelho", suportado: true },
  { id: "retificacoes", grupo: "ocorrencias", nome: "Retificações", descricao: "Solicitações, decisões e eventos de retificação", icon: RefreshCw, cor: "azul", suportado: true },
  { id: "detalhado", grupo: "ocorrencias", nome: "Lista detalhada", descricao: "Registros individuais do período selecionado", icon: List, cor: "cinza", suportado: false, motivoIndisponivel: motivoIndividual },
  { id: "mapa", grupo: "ocorrencias", nome: "Mapa de ocorrências", descricao: "Registros com coordenadas disponíveis", icon: Map, cor: "azul", suportado: false, motivoIndisponivel: "Coordenadas e localização detalhada não fazem parte do agregado autorizado." },
  { id: "desempenho", grupo: "equipe", nome: "Registros por responsável pelo cadastro", descricao: "Contagens por usuário que cadastrou, sem medir participação ou qualidade", icon: UserRound, cor: "roxo", suportado: false, motivoIndisponivel: "O agregado atual não retorna autor, matrícula, nomes ou ranking individual." },
  { id: "abordagens-geral", grupo: "abordagens", nome: "Abordagens — visão geral", descricao: "Totais separados de abordagens de pessoas e veículos", icon: BarChart3, cor: "roxo", suportado: true },
  { id: "abordagens-veiculos", grupo: "abordagens", nome: "Abordagens de veículos", descricao: "Registros, status e fases informadas para veículos", icon: CarFront, cor: "azul", suportado: true },
  { id: "abordagens-pessoas", grupo: "abordagens", nome: "Abordagens de pessoas", descricao: "Registros, status e fases informadas para pessoas", icon: Users, cor: "verde", suportado: true },
];

export function obterRelatorioCatalogo(id: string) {
  return CATALOGO_RELATORIOS.find((item) => item.id === id) ?? null;
}

export function relatorioPodeExportar(id: string) {
  return obterRelatorioCatalogo(id)?.suportado === true;
}

export function resumoRelatorio(id: string, resultado: ResultadoRelatorios): { titulo: string; linhas: Array<[string, string]>; observacao: string } {
  const item = obterRelatorioCatalogo(id);
  if (!item) return { titulo: "Relatório", linhas: [], observacao: "Relatório não encontrado." };
  const n = new Intl.NumberFormat("pt-BR");
  const pct = (value: number | null) => value === null ? "—" : `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  const base: Record<string, Array<[string, string]>> = {
    executivo: [["Ocorrências cadastradas", n.format(resultado.ocorrencias.total_cadastradas)], ["Média diária", resultado.ocorrencias.media_cadastros_por_dia.toLocaleString("pt-BR", { maximumFractionDigits: 1 })], ["Variação do período", resultado.comparacao_periodo_anterior.variacao_pct === null ? "—" : `${resultado.comparacao_periodo_anterior.variacao_pct > 0 ? "+" : ""}${pct(resultado.comparacao_periodo_anterior.variacao_pct)}`], ["Sincronização reconhecida", pct(resultado.ocorrencias.taxa_sincronizacao_pct)]],
    tendencias: [["Meses na série", n.format(resultado.ocorrencias.evolucao_mensal.length)], ["Total no período", n.format(resultado.ocorrencias.total_cadastradas)], ["Mês de maior volume", resultado.ocorrencias.evolucao_mensal.reduce((max, item) => item.total > max.total ? item : max, { mes: "—", total: 0 }).mes]],
    atendimento: [["Atendimentos iniciados", n.format(resultado.duracao_atendimento.total_iniciados)], ["Amostra válida", n.format(resultado.duracao_atendimento.validas)], ["Média", resultado.duracao_atendimento.media_min === null ? "—" : `${resultado.duracao_atendimento.media_min.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} min`], ["Mediana", resultado.duracao_atendimento.mediana_min === null ? "—" : `${resultado.duracao_atendimento.mediana_min.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} min`]],
    "por-tipo": [["Categorias retornadas", n.format(resultado.ocorrencias.por_tipo.length)], ["Maior categoria", resultado.ocorrencias.por_tipo[0]?.rotulo ?? "—"], ["Total classificado", n.format(resultado.ocorrencias.por_tipo.reduce((sum, item) => sum + item.total, 0))]],
    cancelamentos: [["Cancelamentos no período", n.format(resultado.cancelamentos.no_periodo)], ["Sem data de evento", n.format(resultado.cancelamentos.sem_data_na_coorte_criada)]],
    retificacoes: [["Pendentes por solicitação", n.format(resultado.retificacoes.pendentes_por_solicitacao)], ["Aplicadas por evento", n.format(resultado.retificacoes.aplicadas_por_evento)], ["Rejeitadas por decisão", n.format(resultado.retificacoes.rejeitadas_por_decisao)]],
    "abordagens-geral": [["Abordagens de pessoas", n.format(resultado.abordagens.pessoas.total)], ["Abordagens de veículos", n.format(resultado.abordagens.veiculos.total)]],
    "abordagens-veiculos": [["Total de veículos", n.format(resultado.abordagens.veiculos.total)], ["Fases observadas", n.format(resultado.abordagens.veiculos.por_fase.length)]],
    "abordagens-pessoas": [["Total de pessoas", n.format(resultado.abordagens.pessoas.total)], ["Fases observadas", n.format(resultado.abordagens.pessoas.por_fase.length)]],
  };
  return {
    titulo: item.nome,
    linhas: base[id] ?? [],
    observacao: item.suportado ? "Dados calculados exclusivamente pelo RPC agregado autorizado para o período selecionado." : item.motivoIndisponivel ?? "Relatório indisponível no contrato atual.",
  };
}

export const ICONES_RELATORIOS = { Activity, BarChart3, CarFront, Clock3, FileText, List, Map, MapPinned, RefreshCw, ShieldCheck, Tag, UserRound, Users };
