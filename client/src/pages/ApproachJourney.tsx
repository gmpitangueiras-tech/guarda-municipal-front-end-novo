import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CarFront, Check, ChevronRight, CircleAlert, Clock3, History, LoaderCircle, MapPin, Search, ShieldCheck, UserRound, X } from "lucide-react";
import type { PerfilFuncional } from "@/lib/auth";
import ApproachGuidedForm from "@/components/approaches/ApproachGuidedForm";
import { createApproachIdentitySearch } from "@/lib/approachJourneySearch";
import { createDraft, loadHistory, searchIdentity } from "@/lib/approachJourneyApi";
import { loadOfficerOptions, type OfficerOption } from "@/lib/ocorrencias";
import { confirmationQuestion, historyActionDescription, historyActionLabel, historySummaryText, identityPlaceholder, identityQuestion, minimumQueryHint, newApproachQuestion, noHistoryText, searchEmptyText } from "@/lib/approachJourneyCopy";
import type { ApproachHistorySummary, HistoryItem, IdentitySuggestion, JourneyContext } from "@/lib/approachJourneyContracts";

const idempotencyKey = () => typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-approach`;
const date = (value: string | null) => value ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value)) : "Data não informada";
const contextLabel = (context: JourneyContext) => context === "pessoa" ? "Pessoa" : "Veículo";

function identityPayload(identity: IdentitySuggestion, supportId: string): Record<string, unknown> {
  return identity.context === "pessoa"
    ? { nome: identity.nome, cpf: identity.cpf, rg: identity.rg, guarda_apoio_id: supportId }
    : { placa: identity.placa, marca_modelo: identity.marcaModelo, cor: identity.cor, condutor_nome: identity.condutorNome, guarda_apoio_id: supportId };
}

function newIdentityFromQuery(context: JourneyContext, rawQuery: string): IdentitySuggestion {
  const query = rawQuery.trim();
  if (context === "veiculo") return { context, id: `novo-${query}`, placa: query.toUpperCase(), marcaModelo: null, cor: null, condutorNome: null, totalAbordagens: 0, totalOcorrencias: 0 };
  const digits = query.replace(/\D/g, "");
  const cpf = digits.length === 11 ? query : null;
  const rg = !cpf && /^[\d.\-]+$/.test(query) ? query : null;
  return { context, id: `novo-${query}`, nome: cpf || rg ? "Pessoa não identificada" : query, cpf, rg, dataNascimento: null, totalAbordagens: 0, totalOcorrencias: 0 };
}

function SuggestionCard({ suggestion, onSelect }: { suggestion: IdentitySuggestion; onSelect: () => void }) {
  const isPerson = suggestion.context === "pessoa";
  return <button type="button" className="journey-suggestion" onClick={onSelect}>
    <span className="journey-suggestion-icon">{isPerson ? <UserRound size={19} /> : <CarFront size={19} />}</span>
    <span className="journey-suggestion-copy">
      <strong>{isPerson ? suggestion.nome : suggestion.placa}</strong>
      <span>{isPerson ? [suggestion.cpf && `CPF ${suggestion.cpf}`, suggestion.rg && `RG ${suggestion.rg}`, suggestion.dataNascimento && `Nascimento ${suggestion.dataNascimento}`].filter(Boolean).join(" · ") || "Dados de confirmação disponíveis" : [suggestion.marcaModelo, suggestion.cor, suggestion.condutorNome && `Condutor: ${suggestion.condutorNome}`].filter(Boolean).join(" · ") || "Dados do veículo disponíveis"}</span>
      <small>{suggestion.totalAbordagens} {suggestion.totalAbordagens === 1 ? "abordagem" : "abordagens"} · {suggestion.totalOcorrencias} {suggestion.totalOcorrencias === 1 ? "boletim" : "boletins"}</small>
    </span>
    <ChevronRight size={18} aria-hidden="true" />
  </button>;
}

function Confirmation({ suggestion, busy, onConfirm, onBack }: { suggestion: IdentitySuggestion; busy: boolean; onConfirm: () => void; onBack: () => void }) {
  const isPerson = suggestion.context === "pessoa";
  return <section className="journey-panel journey-confirmation" aria-labelledby="journey-confirm-title">
    <div className="journey-panel-heading"><span className="journey-panel-icon">{isPerson ? <UserRound size={21} /> : <CarFront size={21} />}</span><div><p className="journey-eyebrow">CONFIRMAÇÃO RÁPIDA</p><h2 id="journey-confirm-title">{confirmationQuestion(suggestion.context)}</h2><p>Confira os dados antes de puxar o histórico.</p></div></div>
    <dl className="journey-identity-grid">
      {isPerson ? <><div><dt>Nome</dt><dd>{suggestion.nome}</dd></div>{suggestion.cpf ? <div><dt>CPF</dt><dd>{suggestion.cpf}</dd></div> : null}{suggestion.rg ? <div><dt>RG</dt><dd>{suggestion.rg}</dd></div> : null}{suggestion.dataNascimento ? <div><dt>Nascimento</dt><dd>{suggestion.dataNascimento}</dd></div> : null}</> : <><div><dt>Placa</dt><dd>{suggestion.placa}</dd></div>{suggestion.marcaModelo ? <div><dt>Marca/modelo</dt><dd>{suggestion.marcaModelo}</dd></div> : null}{suggestion.cor ? <div><dt>Cor</dt><dd>{suggestion.cor}</dd></div> : null}{suggestion.condutorNome ? <div><dt>Condutor</dt><dd>{suggestion.condutorNome}</dd></div> : null}</>}
    </dl>
    <div className="journey-actions"><button type="button" className="journey-secondary-button" onClick={onBack} disabled={busy}><Search size={16} /> Pesquisar novamente</button><button type="button" className="journey-primary-button" onClick={onConfirm} disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />} Confirmar e continuar</button></div>
  </section>;
}

function HistoryItemCard({ item, context }: { item: HistoryItem; context: JourneyContext }) {
  const kind = context === "pessoa" ? "pessoas" : "veiculos";
  return <article className="journey-history-item"><span className={`journey-history-kind is-${item.kind}`}>{item.kind === "abordagem" ? <UserRound size={14} /> : <History size={14} />}</span><div><strong>{item.title || (item.kind === "abordagem" ? "Abordagem anterior" : "Boletim de ocorrência")}</strong><p><Clock3 size={13} /> {date(item.occurredAt)} {item.location ? <><MapPin size={13} /> {item.location}</> : null}</p>{item.situation ? <small>Situação: {item.situation}</small> : null}</div><a href={`#/abordagens?tipo=${kind}&id=${encodeURIComponent(item.id)}`} aria-label={`Ver detalhes de ${item.title || item.kind}`}>Ver detalhes</a></article>;
}

function HistoryPanel({ context, summary, onStart, onBack, busy }: { context: JourneyContext; summary: ApproachHistorySummary; onStart: () => void; onBack: () => void; busy: boolean }) {
  const [capivaraOpen, setCapivaraOpen] = useState(false);
  const empty = summary.totals.abordagens === 0 && summary.totals.ocorrencias === 0;
  return <section className="journey-panel journey-history-panel" aria-live="polite">
    <div className="journey-panel-heading"><span className="journey-panel-icon"><History size={21} /></span><div><p className="journey-eyebrow">{contextLabel(context).toUpperCase()} · HISTÓRICO</p><h2>{empty ? noHistoryText(context) : historySummaryText(context, summary)}</h2><p>{empty ? "A busca terminou, mas o registro pode começar agora." : historyActionDescription(context)}</p></div></div>
    {empty ? <div className="journey-empty-history"><ShieldCheck size={25} /><strong>Nada anterior por aqui.</strong><span>O sistema não encontrou abordagem nem boletim de ocorrência para esta {context === "pessoa" ? "pessoa" : "veículo"}.</span></div> : <><div className="journey-history-totals"><span><strong>{summary.totals.abordagens}</strong> abordagens</span><span><strong>{summary.totals.ocorrencias}</strong> boletins de ocorrência</span></div><div className="journey-history-list">{summary.items.map((item) => <HistoryItemCard key={`${item.kind}-${item.id}`} item={item} context={context} />)}</div><button type="button" className="journey-capivara-button" onClick={() => setCapivaraOpen((current) => !current)} aria-expanded={capivaraOpen}><History size={16} /> {historyActionLabel()} <small>{capivaraOpen ? "Histórico autorizado aberto" : "Prévia autorizada carregada"}</small></button>{capivaraOpen ? <p className="journey-capivara-note" role="status">Esta é a prévia autorizada disponível agora. Use “Ver detalhes” em cada item para abrir o registro completo sem expor dados fora do acesso permitido.</p> : null}</>}
    <div className="journey-actions"><button type="button" className="journey-secondary-button" onClick={onBack} disabled={busy}><Search size={16} /> Pesquisar novamente</button><button type="button" className="journey-primary-button" onClick={onStart} disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : <ArrowRight size={16} />} {newApproachQuestion(context)}</button></div>
  </section>;
}

export default function ApproachJourney({ profile, context }: { profile: PerfilFuncional; context: JourneyContext }) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<IdentitySuggestion[]>([]);
  const [suggestion, setSuggestion] = useState<IdentitySuggestion | null>(null);
  const [history, setHistory] = useState<ApproachHistorySummary | null>(null);
  const [phase, setPhase] = useState<"search" | "confirm" | "history" | "draft">("search");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [officers, setOfficers] = useState<OfficerOption[]>([]);
  const [supportId, setSupportId] = useState("");
  const searcher = useRef(createApproachIdentitySearch({ delayMs: 300, execute: (value, signal) => searchIdentity(value, 8).then((result) => { if (signal.aborted) return []; return result.filter((item) => item.context === context); }) }));

  useEffect(() => {
    searcher.current.cancel();
    searcher.current = createApproachIdentitySearch({ delayMs: 300, execute: (value, signal) => searchIdentity(value, 8).then((result) => { if (signal.aborted) return []; return result.filter((item) => item.context === context); }) });
    setQuery("");
    setSuggestions([]);
    setSuggestion(null);
    setHistory(null);
    setPhase("search");
    setError(null);
  }, [context]);
  useEffect(() => () => searcher.current.cancel(), []);
  useEffect(() => { void loadOfficerOptions().then(setOfficers).catch(() => setOfficers([])); }, []);
  useEffect(() => {
    let active = true;
    setError(null);
    searcher.current.cancel();
    if (query.trim().length < 3) { setSuggestions([]); setLoading(false); return () => { active = false; }; }
    setLoading(true);
    void searcher.current.search(query).then((result) => { if (active) setSuggestions(result); }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Não foi possível pesquisar agora."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; searcher.current.cancel(); };
  }, [query]);

  function selectIdentity(next: IdentitySuggestion) { setSuggestion(next); setSuggestions([]); setPhase("confirm"); setError(null); }
  function backToSearch() { setPhase("search"); setSuggestion(null); setHistory(null); setDraftId(null); setError(null); }
  async function confirmIdentity() {
    if (!suggestion) return;
    setLoading(true); setError(null);
    try { const next = await loadHistory(suggestion.context, suggestion.id); setHistory(next); setPhase("history"); } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível consultar o histórico."); } finally { setLoading(false); }
  }
  async function startDraftFor(next: IdentitySuggestion) {
    if (!supportId) { setError("Selecione um GM de apoio para registrar a abordagem."); return; }
    setLoading(true); setError(null);
    try { const result = await createDraft(next.context, identityPayload(next, supportId), idempotencyKey()); setSuggestion(next); setDraftId(result.approachId); setPhase("draft"); } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível iniciar o rascunho."); } finally { setLoading(false); }
  }
  function startDraft() { if (suggestion) void startDraftFor(suggestion); }
  function startDraftFromSearch() { if (query.trim().length >= 3) void startDraftFor(newIdentityFromQuery(context, query)); }

  if (phase === "draft" && suggestion && draftId) return <ApproachGuidedForm profile={profile} context={suggestion.context} approachId={draftId} identity={suggestion} onSearchAgain={backToSearch} />;
  return <main className="journey-page"><header className="journey-hero"><a className="journey-back-link" href="#/abordagens"><ArrowLeft size={16} /> Voltar para abordagens</a><p className="journey-eyebrow journey-eyebrow-light">NOVA ABORDAGEM · UM PASSO DE CADA VEZ</p><h1>{phase === "search" ? identityQuestion(context) : phase === "confirm" ? "Vamos conferir juntos." : phase === "history" ? "Aqui está o que encontramos." : "Rascunho iniciado."}</h1><p>{phase === "search" ? context === "pessoa" ? "Digite o nome, RG ou CPF. A busca só consulta o histórico; a nova abordagem começa quando você decidir." : "Digite a placa. A busca só consulta o histórico; a nova abordagem começa quando você decidir." : phase === "draft" ? `O rascunho ${draftId?.slice(0, 8) ?? ""} foi criado para você não perder o trabalho.` : "A decisão continua sendo sua. O sistema só coloca as informações no lugar."}</p><span className="journey-profile"><ShieldCheck size={14} /> {profile.apelido || profile.nome_completo}</span></header>
    <section className="journey-content">
      {phase === "search" ? <section className="journey-panel journey-search-panel"><label className="journey-search-label" htmlFor="journey-query"><span>{identityQuestion(context)}</span><small>{minimumQueryHint(context)}</small></label><div className="journey-search-input"><Search size={19} /><input id="journey-query" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={identityPlaceholder(context)} autoComplete="off" autoFocus /><button type="button" onClick={() => setQuery("")} disabled={!query} aria-label="Limpar busca"><X size={16} /></button></div><label className="journey-support-field" htmlFor="journey-support"><span>Quem vai estar com você?</span><select id="journey-support" value={supportId} onChange={(event) => setSupportId(event.target.value)}><option value="">Selecione um GM de apoio ativo</option>{officers.filter((officer) => officer.id !== profile.id).map((officer) => <option key={officer.id} value={officer.id}>{officer.label}</option>)}</select><small>O apoio precisa ser outro GM ativo e será vinculado ao rascunho.</small></label>{loading ? <p className="journey-search-status" role="status"><LoaderCircle className="spin" size={15} /> Procurando com cuidado…</p> : null}{error ? <p className="journey-error" role="alert"><CircleAlert size={16} /> {error}</p> : null}{!loading && query.trim().length >= 3 && !suggestions.length && !error ? <div className="journey-search-empty" role="status"><p>{searchEmptyText(context)}</p><button type="button" className="journey-primary-button" onClick={startDraftFromSearch} disabled={loading}><ArrowRight size={16} /> Iniciar nova abordagem</button></div> : null}{suggestions.length ? <div className="journey-suggestions" aria-label={`Sugestões de ${context === "pessoa" ? "pessoas" : "veículos"}`}>{suggestions.map((item) => <SuggestionCard key={`${item.context}-${item.id}`} suggestion={item} onSelect={() => selectIdentity(item)} />)}</div> : null}</section> : null}
      {phase === "confirm" && suggestion ? <Confirmation suggestion={suggestion} busy={loading} onConfirm={() => void confirmIdentity()} onBack={backToSearch} /> : null}
      {phase === "history" && suggestion && history ? <HistoryPanel context={suggestion.context} summary={history} busy={loading} onStart={startDraft} onBack={backToSearch} /> : null}
      {phase !== "search" && error ? <p className="journey-error" role="alert"><CircleAlert size={16} /> {error}</p> : null}
    </section>
  </main>;
}
