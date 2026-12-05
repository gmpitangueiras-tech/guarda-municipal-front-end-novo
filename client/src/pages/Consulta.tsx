import { useCallback, useEffect, useState } from "react";
import { ArrowRight, CalendarDays, CarFront, ClipboardList, MapPin, RefreshCw, Search, ShieldCheck, SlidersHorizontal, UserRound, X } from "lucide-react";
import type { PerfilFuncional } from "@/lib/auth";
import { consultaFiltersDefault, searchOperationalRecords, type ConsultaFilters, type ConsultaResult } from "@/lib/consulta";

const date = (value: string | null | undefined) => value ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value.replace(" ", "T"))) : "Data não informada";
const text = (value: string | null | undefined, fallback = "Não informado") => value?.trim() || fallback;

function resultTitle(result: ConsultaResult): string {
  if (result.kind === "ocorrencia") return result.item.identidade;
  return result.kind === "pessoas" ? text(result.item.pessoa?.nome, "Pessoa não identificada") : text(result.item.veiculo?.placa, "Veículo sem placa");
}

function resultSubtitle(result: ConsultaResult): string {
  if (result.kind === "ocorrencia") return result.item.tipo_rotulo;
  return result.kind === "pessoas" ? text(result.item.pessoa?.alcunha || result.item.pessoa?.rg, "Abordagem de pessoa") : [result.item.veiculo?.marca_modelo, result.item.veiculo?.cor].filter(Boolean).join(" · ") || "Abordagem de veículo";
}

function resultDate(result: ConsultaResult): string | null {
  return result.kind === "ocorrencia" ? result.item.data_hora_inicio ?? result.item.criado_em : result.item.data_hora_inicio ?? result.item.criado_em;
}

function resultLocation(result: ConsultaResult): string | null {
  if (result.kind === "ocorrencia") return [result.item.local ?? result.item.rodovia, result.item.bairro].filter(Boolean).join(" · ") || result.item.referencia;
  return result.item.local_abordagem;
}

function resultStatus(result: ConsultaResult): string {
  if (result.kind === "ocorrencia") return result.item.situacao_rotulo;
  return result.item.status_abordagem === "ativa" ? "Em atendimento" : text(result.item.status_abordagem);
}

function ResultCard({ result, onOpen }: { result: ConsultaResult; onOpen: () => void }) {
  const occurrence = result.kind === "ocorrencia";
  return <li><button className="consulta-result-card" type="button" onClick={onOpen}>
    <span className={`consulta-result-icon is-${occurrence ? "occurrence" : result.kind}`} aria-hidden="true">{occurrence ? <ClipboardList size={19} /> : result.kind === "pessoas" ? <UserRound size={19} /> : <CarFront size={19} />}</span>
    <span className="consulta-result-copy"><span className="consulta-result-heading"><strong>{resultTitle(result)}</strong><small>{resultSubtitle(result)}</small></span><span className="consulta-result-status">{resultStatus(result)}</span><span className="consulta-result-meta">{resultDate(result) ? <><CalendarDays size={13} />{date(resultDate(result))}</> : null}{resultLocation(result) ? <><MapPin size={13} />{resultLocation(result)}</> : null}</span></span><span className="consulta-result-open">Ver detalhes <ArrowRight size={15} /></span>
  </button></li>;
}

export default function Consulta({ profile: _profile }: { profile: PerfilFuncional }) {
  const [filters, setFilters] = useState<ConsultaFilters>(() => consultaFiltersDefault());
  const [draft, setDraft] = useState<ConsultaFilters>(() => consultaFiltersDefault());
  const [results, setResults] = useState<ConsultaResult[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [advanced, setAdvanced] = useState(false);

  const load = useCallback(async (nextFilters = filters) => {
    setLoading(true); setError(null);
    try { const response = await searchOperationalRecords(nextFilters); setResults(response.results); setTotal(response.total); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível realizar a consulta."); }
    finally { setLoading(false); }
  }, [filters]);

  useEffect(() => { void load(); }, [load]);

  function apply(event?: React.FormEvent) { event?.preventDefault(); setFilters(draft); void load(draft); }
  function clear() { const next = consultaFiltersDefault(); setDraft(next); setFilters(next); void load(next); }
  function open(result: ConsultaResult) {
    if (result.kind === "ocorrencia") {
      window.location.hash = `#/ocorrencias/${encodeURIComponent(result.item.numero_ocorrencia ?? result.item.id)}`;
    } else {
      const identifier = result.kind === "pessoas" ? result.item.pessoa?.nome ?? result.item.pessoa?.rg ?? result.item.id : result.item.veiculo?.placa ?? result.item.id;
      window.location.hash = `#/abordagens?tipo=${result.kind}&id=${encodeURIComponent(result.item.id)}&busca=${encodeURIComponent(identifier)}`;
    }
  }

  return <main className="consulta-page"><section className="consulta-hero"><div><p className="dashboard-eyebrow">LOCALIZAR REGISTRO</p><h1>Consulta Operacional</h1><p>Encontre ocorrências e abordagens anteriores para confirmar o contexto do atendimento com segurança.</p></div><div className="consulta-hero-badge"><ShieldCheck size={17} /><span>Pesquisa protegida<small>resultados conforme seu acesso</small></span></div></section>
    <section className="consulta-workspace"><form className="consulta-search" onSubmit={(event) => apply(event)}><Search size={18} aria-hidden="true" /><input value={draft.busca} onChange={(event) => setDraft({ ...draft, busca: event.target.value })} placeholder="Nome, placa, CPF, RG, motivo ou local" aria-label="Buscar registros" /><button type="submit">Buscar</button></form><div className="consulta-toolbar"><span>{total ? <><strong>{total}</strong> registros encontrados</> : "Consulta por período e contexto"}</span><button type="button" className={`consulta-filter-toggle${advanced ? " is-active" : ""}`} onClick={() => setAdvanced((value) => !value)}><SlidersHorizontal size={15} /> Filtros</button></div>{advanced ? <div className="consulta-filters"><label>Tipo de registro<select value={draft.tipo} onChange={(event) => setDraft({ ...draft, tipo: event.target.value as ConsultaFilters["tipo"] })}><option value="todos">Todos</option><option value="ocorrencias">Ocorrências</option><option value="pessoas">Abordagens de pessoas</option><option value="veiculos">Abordagens de veículos</option></select></label><label>Situação<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as ConsultaFilters["status"] })}><option value="todos">Todas</option><option value="ativos">Ativos / em atendimento</option><option value="encerrados">Encerrados</option></select></label><label>Data inicial<input type="date" value={draft.de} onChange={(event) => setDraft({ ...draft, de: event.target.value })} /></label><label>Data final<input type="date" value={draft.ate} onChange={(event) => setDraft({ ...draft, ate: event.target.value })} /></label><div className="consulta-filter-actions"><button type="button" className="consulta-clear" onClick={clear}>Limpar</button><button type="button" className="consulta-apply" onClick={() => apply()}>Aplicar filtros</button></div></div> : null}</section>
    <section className="consulta-results" aria-live="polite"><div className="consulta-results-heading"><div><p className="dashboard-eyebrow">HISTÓRICO OPERACIONAL</p><h2>Resultados da consulta</h2></div>{loading ? <span className="consulta-refreshing"><RefreshCw size={14} className="spin" /> Atualizando</span> : null}</div>{error ? <div className="consulta-state is-error"><p>{error}</p><button type="button" onClick={() => void load()}>Tentar novamente</button></div> : loading && !results.length ? <div className="consulta-state"><RefreshCw size={23} className="spin" /><p>Buscando registros protegidos…</p></div> : results.length ? <ul className="consulta-result-list">{results.map((result) => <ResultCard key={`${result.kind}-${result.item.id}`} result={result} onOpen={() => open(result)} />)}</ul> : <div className="consulta-state"><span><Search size={22} /></span><strong>Nenhum registro encontrado</strong><p>Tente outro identificador, local ou período. A consulta não indica risco ou autoria; confirme sempre o contexto do atendimento.</p></div>}</section>
    <p className="consulta-privacy"><ShieldCheck size={15} /> A listagem é operacional e não exibe dados pessoais completos nem URLs permanentes de anexos.</p>
  </main>;
}
