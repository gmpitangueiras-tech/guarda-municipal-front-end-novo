import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  Clock3,
  FileCheck2,
  LoaderCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type { PerfilFuncional } from "@/lib/auth";
import "./OccurrenceRetifications.css";
import {
  getOccurrenceRetificationReadiness,
  listOccurrenceRetifications,
  OccurrenceRetificationDataError,
  requestOccurrenceRetification,
  type RetificationCursor,
  type RetificationListItem,
  type RetificationReadiness,
} from "@/lib/occurrenceRetifications";
import {
  EDITABLE_RETIFICATION_FIELDS,
  validateRetificationReason,
  validateRetificationRpcInput,
  type EditableRetificationField,
  type RetificationFieldValues,
} from "@/lib/occurrenceRetificationsDomain";
import { isActiveRetificationRequester, parseOccurrenceRetificationRoute } from "@/lib/occurrenceRetificationsJourney";

type RequestRow = {
  id: number;
  field: EditableRetificationField | "";
  value: string;
  clear: boolean;
};

const FIELD_LABELS: Record<EditableRetificationField, string> = {
  nome_solicitante: "Nome do solicitante",
  cpf_solicitante: "CPF do solicitante",
  rg_solicitante: "RG do solicitante",
  telefone_solicitante: "Telefone do solicitante",
  endereco_solicitante: "Endereço do solicitante",
  bairro_solicitante: "Bairro do solicitante",
  complemento: "Complemento do endereço",
  identificacao_adicional: "Identificação adicional",
  codigo_municipal: "Código municipal",
  local_ocorrencia: "Local da ocorrência",
  rodovia: "Rodovia",
  bairro_ocorrencia: "Bairro da ocorrência",
  referencia: "Ponto de referência",
  observacoes: "Observações do registro",
  codigo_operacional: "Código operacional",
  tipo_ocorrencia: "Tipo de ocorrência",
  sub_tipo_ocorrencia: "Subtipo da ocorrência",
  gravidade: "Gravidade",
  numero_bo: "Número do BO externo",
  orgao_bo: "Órgão do BO externo",
  data_bo: "Data do BO externo",
};

function blankRow(): RequestRow {
  return { id: Date.now() + Math.random(), field: "", value: "", clear: false };
}

function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function displayDate(value: string): string {
  const parsed = new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(parsed);
}

function statusLabel(status: RetificationListItem["status"]): string {
  if (status === "pending_rectification") return "Em análise";
  if (status === "rectified") return "Aprovada";
  return "Rejeitada";
}

function toFields(rows: RequestRow[]): RetificationFieldValues | null {
  const fields: RetificationFieldValues = {};
  const used = new Set<EditableRetificationField>();
  for (const row of rows) {
    if (!row.field || used.has(row.field)) return null;
    const value = row.clear ? null : row.value.trim();
    if (!row.clear && !value) return null;
    used.add(row.field);
    fields[row.field] = value;
  }
  return Object.keys(fields).length ? fields : null;
}

export default function OccurrenceRetifications({ profile }: { profile: PerfilFuncional }) {
  const context = parseOccurrenceRetificationRoute(window.location.hash);
  const requester = isActiveRetificationRequester(profile);
  const [readiness, setReadiness] = useState<RetificationReadiness | null>(null);
  const [readinessLoading, setReadinessLoading] = useState(false);
  const [readinessError, setReadinessError] = useState<string | null>(null);
  const [items, setItems] = useState<RetificationListItem[]>([]);
  const [cursor, setCursor] = useState<RetificationCursor | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [listLoading, setListLoading] = useState(false);
  const [listLoadingMore, setListLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [rows, setRows] = useState<RequestRow[]>(() => [blankRow()]);
  const [justification, setJustification] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [receipt, setReceipt] = useState<{ id: string; versionNumber: number } | null>(null);
  const idempotencyKey = useRef<string | null>(null);
  const requestRevision = useRef(0);
  const listRevision = useRef(0);
  const activeListRequest = useRef<number | null>(null);
  const allowedRequester = requester;

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const loadReadiness = useCallback(async () => {
    if (!context.occurrenceId || !allowedRequester) return;
    const revision = ++requestRevision.current;
    setReadinessLoading(true);
    setReadinessError(null);
    try {
      const result = await getOccurrenceRetificationReadiness(context.occurrenceId);
      if (requestRevision.current === revision) setReadiness(result);
    } catch (cause) {
      if (requestRevision.current === revision) {
        setReadinessError(cause instanceof Error ? cause.message : "Não foi possível verificar este BO.");
      }
    } finally {
      if (requestRevision.current === revision) setReadinessLoading(false);
    }
  }, [allowedRequester, context.occurrenceId]);

  useEffect(() => {
    if (context.creating && context.occurrenceId && allowedRequester) void loadReadiness();
    return () => { requestRevision.current += 1; };
  }, [context.creating, context.occurrenceId, allowedRequester, loadReadiness]);

  const loadMine = useCallback(async (append: boolean) => {
    if (!allowedRequester) return;
    // Impede dois cliques de paginação com o mesmo cursor; um refresh pode superseder
    // a página em voo e invalida sua resposta antes de substituir a lista.
    if (append && activeListRequest.current !== null) return;
    if (append && (!hasMore || !cursor)) return;
    const revision = ++listRevision.current;
    activeListRequest.current = revision;
    setListError(null);
    if (append) {
      setListLoadingMore(true);
      setListLoading(false);
    } else {
      setListLoading(true);
      setListLoadingMore(false);
    }
    try {
      const page = await listOccurrenceRetifications("mine", 25, append ? cursor : null);
      if (listRevision.current !== revision) return;
      setItems((current) => append
        ? [...current, ...page.items.filter((item) => !current.some((existing) => existing.id === item.id))]
        : page.items);
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (cause) {
      if (listRevision.current === revision) {
        setListError(cause instanceof Error ? cause.message : "Não foi possível carregar suas solicitações.");
      }
    } finally {
      if (activeListRequest.current === revision) {
        activeListRequest.current = null;
        setListLoading(false);
        setListLoadingMore(false);
      }
    }
  }, [allowedRequester, cursor, hasMore]);

  useEffect(() => {
    if (!context.creating && allowedRequester) void loadMine(false);
    // O carregamento inicial não deve disparar de novo quando a paginação altera cursor/hasMore.
    // loadMine usa o cursor mais recente quando é chamada pelo botão “Carregar anteriores”.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context.creating, allowedRequester]);

  function changeRows(update: (current: RequestRow[]) => RequestRow[]) {
    idempotencyKey.current = null;
    setFormError(null);
    setReceipt(null);
    setRows(update);
  }

  function updateRow(id: number, patch: Partial<RequestRow>) {
    changeRows((current) => current.map((row) => row.id === id ? { ...row, ...patch } : row));
  }

  function validateForReview(): boolean {
    if (!context.occurrenceId) {
      setFormError("Não identificamos o BO de origem. Volte à lista e abra o registro novamente.");
      return false;
    }
    const fields = toFields(rows);
    if (!fields) {
      setFormError("Escolha campos diferentes e informe o novo valor ou marque que deseja limpar o valor atual.");
      return false;
    }
    const justificationError = validateRetificationReason(justification);
    if (justificationError) {
      setFormError("Explique o motivo da retificação com pelo menos 10 caracteres.");
      return false;
    }
    const validationError = validateRetificationRpcInput({
      originalOccurrenceId: context.occurrenceId,
      justification,
      fields,
    });
    if (validationError) {
      setFormError("Revise os campos e a justificativa antes de continuar.");
      return false;
    }
    setFormError(null);
    return true;
  }

  async function submitRequest() {
    if (!context.occurrenceId || !readiness?.canRequest || submitting || !online) return;
    if (!validateForReview()) {
      setReviewing(false);
      return;
    }
    const fields = toFields(rows);
    if (!fields) return;
    const payload = {
      originalOccurrenceId: context.occurrenceId,
      justification: justification.trim(),
      fields,
    };
    if (!idempotencyKey.current) idempotencyKey.current = newIdempotencyKey();
    setSubmitting(true);
    setFormError(null);
    try {
      const result = await requestOccurrenceRetification(payload, idempotencyKey.current);
      setReceipt({ id: result.id, versionNumber: result.versionNumber });
      setReviewing(false);
    } catch (cause) {
      if (cause instanceof OccurrenceRetificationDataError && cause.code === "already_pending") {
        await loadReadiness();
      }
      setFormError(cause instanceof Error ? cause.message : "Não foi possível enviar a solicitação.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reviewing) {
      if (validateForReview()) setReviewing(true);
      return;
    }
    void submitRequest();
  }

  if (!requester) {
    return (
      <main className="retification-page">
        <div className="retification-content">
          <header className="retification-heading"><p className="dashboard-eyebrow">CENTRAL DE OCORRÊNCIAS</p><h1>Minhas retificações</h1></header>
          <section className="retification-state-card is-error" role="alert">
            <CircleAlert size={22} aria-hidden="true" />
            <div><strong>Fluxo indisponível para este perfil</strong><p>Esta jornada é destinada a Guardas Municipais ativos. Supervisores e administradores atuam em uma fila separada.</p></div>
          </section>
          <a className="retification-back-link" href="#/ocorrencias"><ArrowLeft size={16} aria-hidden="true" /> Voltar às ocorrências</a>
        </div>
      </main>
    );
  }

  if (context.creating && !context.occurrenceId) {
    return (
      <main className="retification-page">
        <div className="retification-content">
          <a className="retification-back-link" href="#/ocorrencias"><ArrowLeft size={16} aria-hidden="true" /> Voltar às ocorrências</a>
          <header className="retification-heading"><p className="dashboard-eyebrow">JORNADA DO SOLICITANTE</p><h1>Solicitar retificação</h1></header>
          <section className="retification-state-card is-error" role="alert"><CircleAlert size={22} aria-hidden="true" /><div><strong>BO de origem não informado</strong><p>Abra um BO na lista de ocorrências e escolha “Solicitar retificação” para continuar.</p></div></section>
        </div>
      </main>
    );
  }

  const selectedFields = rows.flatMap((row) => row.field ? [row.field] : []);
  const fieldsForReview = toFields(rows);
  const latest = readiness?.myLatestRequest;

  return (
    <main className="retification-page">
      <div className="retification-content">
        <a className="retification-back-link" href={context.creating ? "#/ocorrencias" : "#/inicio"}>
          <ArrowLeft size={16} aria-hidden="true" /> {context.creating ? "Voltar às ocorrências" : "Voltar ao início"}
        </a>

        {context.creating ? (
          <>
            <header className="retification-heading">
              <p className="dashboard-eyebrow">JORNADA DO SOLICITANTE · ETAPA 1 DE 2</p>
              <h1>Solicitar retificação</h1>
              <p>Informe somente os dados que precisam de correção. O BO original permanece intacto até a decisão da supervisão.</p>
            </header>
            <section className="retification-source-card" aria-label="BO selecionado">
              <span className="retification-source-icon"><ClipboardList size={20} aria-hidden="true" /></span>
              <span><small>BO selecionado</small><strong>{context.occurrenceLabel || "Registro escolhido na lista de ocorrências"}</strong><small>Identificador protegido: {context.occurrenceId}</small></span>
              <ShieldCheck size={18} aria-label="Verificação feita pelo servidor" />
            </section>

            {readinessLoading ? (
              <div className="retification-state-card" role="status"><LoaderCircle className="spin" size={20} aria-hidden="true" /><span>Verificando sua permissão e a situação atual do BO…</span></div>
            ) : readinessError ? (
              <section className="retification-state-card is-error" role="alert"><CircleAlert size={22} aria-hidden="true" /><div><strong>Não foi possível confirmar a elegibilidade</strong><p>{readinessError}</p><button type="button" onClick={() => void loadReadiness()}><RefreshCw size={15} aria-hidden="true" /> Verificar novamente</button></div></section>
            ) : !readiness?.canRequest ? (
              <section className="retification-state-card is-error" role="status">
                <CircleAlert size={22} aria-hidden="true" />
                <div>
                  <strong>{readiness?.reasonCode === "already_pending" ? "Já existe uma solicitação em análise" : "Este BO não está elegível agora"}</strong>
                  <p>{readiness?.reasonCode === "already_pending" ? "Aguarde a decisão da supervisão. Você pode acompanhar o andamento em Minhas retificações." : "A solicitação só pode ser iniciada por um Guarda ativo autorizado para um BO elegível."}</p>
                  {latest ? <p className="retification-latest-note">Última solicitação: versão {latest.versionNumber} · {statusLabel(latest.status)}.</p> : null}
                  <a className="retification-inline-link" href="#/retificacoes">Acompanhar minhas solicitações <ArrowRight size={15} aria-hidden="true" /></a>
                </div>
              </section>
            ) : receipt ? (
              <section className="retification-success-card" role="status" aria-live="polite">
                <span><CheckCircle2 size={26} aria-hidden="true" /></span>
                <div><p className="dashboard-eyebrow">PEDIDO ENVIADO</p><h2>Solicitação encaminhada para análise</h2><p>O BO original não foi alterado. A versão proposta só será aplicada após a decisão de um Supervisor ou Administrador autorizado.</p><small>Versão {receipt.versionNumber} · Protocolo {receipt.id}</small></div>
                <div className="retification-success-actions"><a className="retification-primary-button" href="#/retificacoes">Ver minhas solicitações <ArrowRight size={16} aria-hidden="true" /></a><a className="retification-secondary-button" href="#/ocorrencias">Voltar às ocorrências</a></div>
              </section>
            ) : (
              <form className="retification-form" onSubmit={handleSubmit} aria-busy={submitting}>
                <section className="retification-form-section" aria-labelledby="retification-fields-title">
                  <div className="retification-section-heading"><span><FileCheck2 size={18} aria-hidden="true" /></span><div><h2 id="retification-fields-title">O que precisa ser corrigido?</h2><p>Adicione apenas campos que devem mudar. Os envolvidos serão preservados pelo servidor; não inclua anexos ou assinaturas.</p></div></div>
                  <div className="retification-rows">
                    {rows.map((row, index) => (
                      <fieldset className="retification-field-row" key={row.id} disabled={submitting}>
                        <legend>Campo {index + 1}</legend>
                        <label className="retification-field">
                          <span>Campo do BO</span>
                          <select value={row.field} onChange={(event) => updateRow(row.id, { field: event.target.value as EditableRetificationField | "", value: "", clear: false })} required>
                            <option value="">Escolha o dado a corrigir</option>
                            {EDITABLE_RETIFICATION_FIELDS.map((field) => <option key={field} value={field} disabled={selectedFields.includes(field) && row.field !== field}>{FIELD_LABELS[field]}</option>)}
                          </select>
                        </label>
                        {row.field ? (
                          <>
                            <label className="retification-field">
                              <span>Novo valor para “{FIELD_LABELS[row.field]}”</span>
                              {row.field === "observacoes" || row.field === "identificacao_adicional" || row.field === "complemento" ? (
                                <textarea rows={3} maxLength={2000} value={row.value} disabled={row.clear} onChange={(event) => updateRow(row.id, { value: event.target.value })} placeholder="Digite o valor corrigido" />
                              ) : (
                                <input type={row.field === "data_bo" ? "date" : "text"} maxLength={250} value={row.value} disabled={row.clear} onChange={(event) => updateRow(row.id, { value: event.target.value })} placeholder="Digite o valor corrigido" />
                              )}
                            </label>
                            <label className="retification-clear-field"><input type="checkbox" checked={row.clear} onChange={(event) => updateRow(row.id, { clear: event.target.checked, value: event.target.checked ? "" : row.value })} /><span>Remover o valor atual deste campo</span></label>
                          </>
                        ) : null}
                        {rows.length > 1 ? <button className="retification-remove-row" type="button" onClick={() => changeRows((current) => current.filter((item) => item.id !== row.id))} aria-label={`Remover campo ${index + 1}`}><Trash2 size={15} aria-hidden="true" /> Remover campo</button> : null}
                      </fieldset>
                    ))}
                  </div>
                  <button className="retification-add-field" type="button" onClick={() => changeRows((current) => [...current, blankRow()])} disabled={submitting || selectedFields.length >= EDITABLE_RETIFICATION_FIELDS.length}><Plus size={16} aria-hidden="true" /> Adicionar outro campo</button>
                </section>

                <section className="retification-form-section" aria-labelledby="retification-reason-title">
                  <div className="retification-section-heading"><span><ClipboardList size={18} aria-hidden="true" /></span><div><h2 id="retification-reason-title">Motivo da solicitação</h2><p>Explique por que a informação precisa ser retificada. Mínimo de 10 caracteres.</p></div></div>
                  <label className="retification-field"><span>Justificativa</span><textarea rows={4} maxLength={2000} value={justification} disabled={submitting} onChange={(event) => { idempotencyKey.current = null; setJustification(event.target.value); setFormError(null); setReceipt(null); }} placeholder="Descreva o motivo da correção de forma objetiva" aria-describedby="retification-justification-help" required /><small id="retification-justification-help">{justification.trim().length} / 10 caracteres mínimos</small></label>
                </section>

                <aside className="retification-process-note"><ShieldCheck size={18} aria-hidden="true" /><p>A solicitação será revisada por outro Supervisor ou Administrador. Nenhuma alteração será aplicada ao BO enquanto estiver pendente.</p></aside>
                {!online ? <p className="retification-offline-note" role="status">Sem conexão. O pedido não será colocado em fila; reconecte antes de enviar.</p> : null}
                {formError ? <p className="retification-form-error" role="alert"><CircleAlert size={16} aria-hidden="true" />{formError}</p> : null}

                {reviewing ? (
                  <section className="retification-review" aria-labelledby="retification-review-title">
                    <div className="retification-section-heading"><span><Check size={18} aria-hidden="true" /></span><div><h2 id="retification-review-title">Revise antes de enviar</h2><p>Confirme cada valor e a justificativa; o registro original permanece inalterado até aprovação.</p></div></div>
                    <dl className="retification-review-list">{fieldsForReview ? Object.entries(fieldsForReview).map(([field, value]) => <div key={field}><dt>{FIELD_LABELS[field as EditableRetificationField]}</dt><dd>{value === null ? "Remover valor atual" : value}</dd></div>) : null}<div><dt>Justificativa</dt><dd>{justification.trim()}</dd></div></dl>
                    <div className="retification-form-actions"><button type="button" className="retification-secondary-button" onClick={() => { setReviewing(false); setFormError(null); }} disabled={submitting}>Voltar e editar</button><button type="submit" className="retification-primary-button" disabled={submitting || !online}>{submitting ? <><LoaderCircle className="spin" size={16} aria-hidden="true" /> Enviando…</> : <>Confirmar envio <ArrowRight size={16} aria-hidden="true" /></>}</button></div>
                  </section>
                ) : (
                  <button className="retification-primary-button retification-continue" type="submit" disabled={!readiness.canRequest || !online}><span>Revisar solicitação</span><ArrowRight size={17} aria-hidden="true" /></button>
                )}
              </form>
            )}
          </>
        ) : (
          <>
            <header className="retification-heading retification-list-heading">
              <p className="dashboard-eyebrow">JORNADA DO SOLICITANTE</p>
              <h1>Minhas retificações</h1>
              <p>Acompanhe os pedidos feitos por você. Cada BO pode ter apenas uma solicitação pendente.</p>
              <a className="retification-primary-button" href="#/ocorrencias"><ClipboardList size={16} aria-hidden="true" /> Localizar um BO <ArrowRight size={16} aria-hidden="true" /></a>
            </header>
            {!online ? <p className="retification-offline-note" role="status">Sem conexão. A lista mostra apenas os dados que o servidor conseguir carregar.</p> : null}
            {listError ? <section className="retification-state-card is-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><div><strong>Não foi possível carregar seus pedidos</strong><p>{listError}</p><button type="button" onClick={() => void loadMine(false)} disabled={listLoading || listLoadingMore}><RefreshCw size={15} aria-hidden="true" /> Tentar novamente</button></div></section> : null}
            {listLoading ? <div className="retification-state-card" role="status"><LoaderCircle className="spin" size={20} aria-hidden="true" /><span>Carregando suas solicitações…</span></div> : null}
            {!listLoading && !listError && items.length === 0 ? <section className="retification-empty-card"><span><ClipboardList size={24} aria-hidden="true" /></span><strong>Você ainda não tem solicitações</strong><p>Encontre o BO nas ocorrências e inicie uma solicitação quando houver informação para corrigir.</p><a className="retification-secondary-button" href="#/ocorrencias">Ir para ocorrências <ArrowRight size={15} aria-hidden="true" /></a></section> : null}
            {items.length > 0 ? <section className="retification-request-list" aria-label="Solicitações de retificação enviadas"><div className="retification-list-caption"><span><Clock3 size={15} aria-hidden="true" /> Histórico do solicitante</span><button type="button" onClick={() => void loadMine(false)} disabled={listLoading || listLoadingMore}><RefreshCw size={14} className={listLoading || listLoadingMore ? "spin" : ""} aria-hidden="true" /> Atualizar</button></div>{items.map((item) => <article className="retification-request-card" key={item.id}><div className="retification-request-card-top"><span className={`retification-status is-${item.status}`}>{statusLabel(item.status)}</span><time dateTime={item.requestedAt}>{displayDate(item.requestedAt)}</time></div><h2>{item.occurrenceNumber || item.temporaryNumber || "BO sem número"}</h2><p className="retification-request-version">Versão proposta {item.versionNumber}</p><p className="retification-request-justification">“{item.justificationPreview || "Justificativa enviada"}{item.justificationPreview.length >= 180 ? "…" : ""}”</p>{item.status === "rectification_rejected" && item.decisionReason ? <p className="retification-decision-reason"><strong>Motivo da rejeição:</strong> {item.decisionReason}</p> : null}{item.decisionAt ? <small className="retification-decision-date">Decidida em {displayDate(item.decisionAt)}</small> : null}</article>)}</section> : null}
            {hasMore ? <div className="retification-load-more"><button type="button" onClick={() => void loadMine(true)} disabled={listLoading || listLoadingMore}>{listLoadingMore ? <><LoaderCircle className="spin" size={15} aria-hidden="true" /> Carregando…</> : <>Carregar solicitações anteriores <ArrowRight size={15} aria-hidden="true" /></>}</button></div> : null}
            <p className="retification-privacy-note"><ShieldCheck size={15} aria-hidden="true" />A lista é carregada pela RPC autorizada para o perfil autenticado; dados pessoais dos envolvidos não aparecem aqui.</p>
          </>
        )}
      </div>
    </main>
  );
}
