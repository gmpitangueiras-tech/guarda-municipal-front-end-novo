import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CircleAlert, Cloud, FileCheck2, LoaderCircle, Save, ShieldCheck } from "lucide-react";
import type { PerfilFuncional } from "@/lib/auth";
import { finalizarAbordagem, uploadApproachAttachments, type ApproachAttachmentDraft, type ApproachKind } from "@/lib/abordagens";
import { loadOfficerOptions, type OfficerOption } from "@/lib/ocorrencias";
import { questionForField } from "@/lib/approachJourneyCopy";
import { saveDraftFields, type ApproachDraftFields } from "@/lib/approachJourneyApi";
import { createApproachDraftAutosave } from "@/lib/approachDraft";
import OccurrenceAttachments, { type AnexoRascunho } from "@/components/occurrences/OccurrenceAttachments";
import type { IdentitySuggestion, JourneyContext } from "@/lib/approachJourneyContracts";

type GuidedFields = ApproachDraftFields & { nome: string; cpf: string; rg: string; placa: string; marca_modelo: string; cor: string; condutor_nome: string; condutor_cpf: string; motivo: string; local_abordagem: string; tipo_atendimento: string; providencia: string; observacoes: string; guarda_apoio_id: string };
type Props = { profile: PerfilFuncional; context: JourneyContext; approachId: string; identity: IdentitySuggestion; onSearchAgain: () => void };
type Step = { key: string; title: string; fields: Array<keyof GuidedFields>; required?: Array<keyof GuidedFields> };

const stepsFor = (context: JourneyContext): Step[] => context === "pessoa" ? [
  { key: "motivo", title: "Qual é o motivo da abordagem?", fields: ["motivo"], required: ["motivo"] },
  { key: "local", title: "Onde esta abordagem está acontecendo?", fields: ["local_abordagem"], required: ["local_abordagem"] },
  { key: "atendimento", title: "Como foi o atendimento?", fields: ["tipo_atendimento"] },
  { key: "providencia", title: "Qual providência foi tomada?", fields: ["providencia"] },
  { key: "observacoes", title: "Há alguma observação importante?", fields: ["observacoes"] },
  { key: "apoio", title: "Quem é o GM de apoio?", fields: ["guarda_apoio_id"], required: ["guarda_apoio_id"] },
  { key: "anexos", title: "Você quer anexar alguma foto, áudio, vídeo ou documento?", fields: [] },
  { key: "finalizar", title: "Está tudo certo para finalizar esta abordagem?", fields: [] },
] : [
  { key: "placa", title: "Qual é a placa do veículo?", fields: ["placa"], required: ["placa"] },
  { key: "veiculo", title: "Qual é a marca, o modelo e a cor?", fields: ["marca_modelo", "cor"] },
  { key: "condutor", title: "Quem está conduzindo o veículo?", fields: ["condutor_nome", "condutor_cpf"] },
  { key: "motivo", title: "Qual é o motivo da abordagem?", fields: ["motivo"], required: ["motivo"] },
  { key: "local", title: "Onde esta abordagem está acontecendo?", fields: ["local_abordagem"], required: ["local_abordagem"] },
  { key: "atendimento", title: "Como foi o atendimento?", fields: ["tipo_atendimento"] },
  { key: "providencia", title: "Qual providência foi tomada?", fields: ["providencia"] },
  { key: "observacoes", title: "Há alguma observação importante?", fields: ["observacoes"] },
  { key: "apoio", title: "Quem é o GM de apoio?", fields: ["guarda_apoio_id"], required: ["guarda_apoio_id"] },
  { key: "anexos", title: "Você quer anexar alguma foto, áudio, vídeo ou documento?", fields: [] },
  { key: "finalizar", title: "Está tudo certo para finalizar esta abordagem?", fields: [] },
];

const initialFields = (identity: IdentitySuggestion): GuidedFields => identity.context === "pessoa" ? { nome: identity.nome, cpf: identity.cpf ?? "", rg: identity.rg ?? "", placa: "", marca_modelo: "", cor: "", condutor_nome: "", condutor_cpf: "", motivo: "", local_abordagem: "", tipo_atendimento: "rotina", providencia: "", observacoes: "", guarda_apoio_id: "" } : { nome: "", cpf: "", rg: "", placa: identity.placa, marca_modelo: identity.marcaModelo ?? "", cor: identity.cor ?? "", condutor_nome: identity.condutorNome ?? "", condutor_cpf: "", motivo: "", local_abordagem: "", tipo_atendimento: "rotina", providencia: "", observacoes: "", guarda_apoio_id: "" };

function displayValue(value: string | null | undefined): string { return value?.trim() || "Ainda não informado"; }

export default function ApproachGuidedForm({ profile, context, approachId, identity, onSearchAgain }: Props) {
  const kind: ApproachKind = context === "pessoa" ? "pessoas" : "veiculos";
  const steps = useMemo(() => stepsFor(context), [context]);
  const [fields, setFields] = useState<GuidedFields>(() => initialFields(identity));
  const [stepIndex, setStepIndex] = useState(0);
  const [officers, setOfficers] = useState<OfficerOption[]>([]);
  const [attachments, setAttachments] = useState<AnexoRascunho[]>([]);
  const [sentAttachmentIds, setSentAttachmentIds] = useState<ReadonlySet<string>>(new Set());
  const [saveState, setSaveState] = useState<"idle" | "pending" | "saving" | "saved" | "offline" | "error">("idle");
  const [saving, setSaving] = useState(false);
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [finishedAt, setFinishedAt] = useState<string | null>(null);
  const [autosave] = useState(() => createApproachDraftAutosave({ delayMs: 500, save: (next) => saveDraftFields({ context, approachId, fields: next }) }));
  const step = steps[stepIndex];

  useEffect(() => { void loadOfficerOptions().then(setOfficers).catch(() => setOfficers([])); return () => autosave.cancel(); }, [autosave]);
  useEffect(() => { const onlineNow = () => { setOnline(true); setSaveState((current) => current === "offline" ? "idle" : current); }; const offlineNow = () => { setOnline(false); setSaveState("offline"); }; window.addEventListener("online", onlineNow); window.addEventListener("offline", offlineNow); return () => { window.removeEventListener("online", onlineNow); window.removeEventListener("offline", offlineNow); }; }, []);

  function update(key: keyof GuidedFields, value: string) {
    setFields((current) => ({ ...current, [key]: value }));
    if (!online) { setSaveState("offline"); return; }
    setSaveState("pending");
    void autosave.schedule({ [key]: value } as ApproachDraftFields).then(() => setSaveState("saved")).catch(() => setSaveState("error"));
  }
  function validateCurrent(): boolean {
    const missing = step.required?.find((key) => !String(fields[key] ?? "").trim());
    if (!missing) return true;
    setError(step.key === "apoio" ? "Escolha um GM de apoio ativo, diferente de você." : "Responda esta pergunta antes de continuar.");
    return false;
  }
  async function flushPending() { try { await autosave.flush(); } catch (cause) { if (cause instanceof Error && cause.message === "Nenhuma resposta válida para salvar.") return; throw cause; } }
  async function next() { setError(null); if (!validateCurrent()) return; setSaving(true); try { await flushPending(); setStepIndex((current) => Math.min(steps.length - 1, current + 1)); } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar esta resposta."); setSaveState("error"); } finally { setSaving(false); } }
  async function previous() { setError(null); await flushPending().catch(() => undefined); setStepIndex((current) => Math.max(0, current - 1)); }
  async function saveAndExit() { setError(null); if (!online) { setError("Você está sem conexão. Reconecte-se para salvar o rascunho antes de sair."); setSaveState("offline"); return; } setSaving(true); try { await flushPending(); window.location.hash = "/abordagens"; } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar o rascunho."); } finally { setSaving(false); } }
  async function finish() {
    setError(null);
    if (!fields.motivo.trim() || !fields.local_abordagem.trim() || !fields.guarda_apoio_id) { setError("Antes de finalizar, informe o motivo, o local e um GM de apoio ativo."); return; }
    if (!online) { setError("Você está sem conexão. A abordagem não será finalizada até o servidor confirmar o salvamento."); setSaveState("offline"); return; }
    setSaving(true); setSaveState("saving");
    try {
      await flushPending();
      const pending = attachments.filter((attachment) => !sentAttachmentIds.has(attachment.id));
      if (pending.length) {
        const upload = await uploadApproachAttachments({ approachId, kind, profileId: profile.id, attachments: pending as ApproachAttachmentDraft[] });
        setSentAttachmentIds((current) => new Set([...current, ...upload.enviados]));
        if (upload.falhas.length) throw new Error("A abordagem foi salva, mas alguns anexos não foram enviados. Tente novamente sem criar outro registro.");
      }
      await finalizarAbordagem({ id: approachId, kind });
      setFinishedAt(new Date().toISOString()); setFinished(true); setSaveState("saved");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível finalizar esta abordagem."); setSaveState("error"); } finally { setSaving(false); }
  }

  if (finished) return <main className="guided-page"><section className="guided-finished" role="status"><span className="guided-finished-icon"><Check size={28} /></span><p className="journey-eyebrow">ABORDAGEM FINALIZADA</p><h1>Está tudo registrado para esta {context === "pessoa" ? "pessoa" : "veículo"}.</h1><p>O registro foi finalizado com segurança. A consulta, os anexos privados e as ações posteriores continuam disponíveis na Central.</p><dl className="guided-summary-grid"><div><dt>Identificação</dt><dd>{identity.context === "pessoa" ? identity.nome : identity.placa}</dd></div><div><dt>Motivo</dt><dd>{displayValue(fields.motivo)}</dd></div><div><dt>Local</dt><dd>{displayValue(fields.local_abordagem)}</dd></div><div><dt>Finalizado em</dt><dd>{finishedAt ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(finishedAt)) : "Agora"}</dd></div></dl><div className="guided-actions"><button type="button" className="journey-secondary-button" onClick={onSearchAgain}><ArrowLeft size={16} /> Voltar à busca</button><a className="journey-primary-button" href={`#/abordagens?tipo=${kind}`}><FileCheck2 size={16} /> Consultar registros</a></div></section></main>;

  const progress = Math.round(((stepIndex + 1) / steps.length) * 100);
  const input = (key: keyof GuidedFields, label: string, placeholder = "") => <label className="guided-field"><span>{label}</span><input value={String(fields[key] ?? "")} onChange={(event) => update(key, event.target.value)} placeholder={placeholder} autoFocus={step.fields[0] === key} /></label>;
  return <main className="guided-page"><header className="guided-header"><button type="button" className="guided-back" onClick={onSearchAgain}><ArrowLeft size={16} /> Nova busca</button><p className="journey-eyebrow journey-eyebrow-light">JORNADA GUIADA · {context === "pessoa" ? "PESSOA" : "VEÍCULO"}</p><h1>{context === "pessoa" ? "Vamos registrar esta abordagem." : "Vamos registrar esta abordagem do veículo."}</h1><p>Uma pergunta por vez. O rascunho é salvo enquanto você responde.</p><span className="guided-identity"><ShieldCheck size={14} /> {identity.context === "pessoa" ? identity.nome : identity.placa}</span></header><section className="guided-content"><div className="guided-progress" aria-label={`Etapa ${stepIndex + 1} de ${steps.length}`}><span><b>{String(stepIndex + 1).padStart(2, "0")}</b> de {String(steps.length).padStart(2, "0")}</span><div><i style={{ width: `${progress}%` }} /></div><small>{progress}%</small></div><section className="guided-question-card" aria-labelledby="guided-question-title"><p className="journey-eyebrow">PERGUNTA {stepIndex + 1}</p><h2 id="guided-question-title">{questionForField(context, step.key)}</h2>{step.key === "atendimento" ? <div className="guided-choice-grid">{[["rotina", "Atendimento de rotina"], ["solicitacao", "A pedido de alguém"], ["ocorrencia", "Ligado a uma ocorrência"]].map(([value, label]) => <label key={value} className={`guided-choice${fields.tipo_atendimento === value ? " is-selected" : ""}`}><input type="radio" name="tipo-atendimento" value={value} checked={fields.tipo_atendimento === value} onChange={() => update("tipo_atendimento", value)} /><span>{label}</span></label>)}</div> : null}{step.key === "apoio" ? <label className="guided-field"><span>GM que estará com você</span><select value={fields.guarda_apoio_id} onChange={(event) => update("guarda_apoio_id", event.target.value)} autoFocus><option value="">Escolha um GM ativo</option>{officers.filter((officer) => officer.id !== profile.id).map((officer) => <option key={officer.id} value={officer.id}>{officer.label}</option>)}</select></label> : null}{step.key === "anexos" ? <><p className="guided-question-help">Você pode anexar agora ou seguir sem arquivo. Os anexos continuam privados.</p><OccurrenceAttachments modo="completo" anexos={attachments} onAdicionar={(items) => setAttachments((current) => [...current, ...items])} onRemover={(id) => setAttachments((current) => current.filter((item) => item.id !== id))} enviadoIds={sentAttachmentIds} bloqueado={saving || !online} /></> : null}{step.key === "finalizar" ? <div className="guided-final-review"><p>Confira o resumo antes de fechar:</p><dl><div><dt>Identificação</dt><dd>{identity.context === "pessoa" ? identity.nome : identity.placa}</dd></div><div><dt>Motivo</dt><dd>{displayValue(fields.motivo)}</dd></div><div><dt>Local</dt><dd>{displayValue(fields.local_abordagem)}</dd></div><div><dt>GM de apoio</dt><dd>{officers.find((officer) => officer.id === fields.guarda_apoio_id)?.label ?? "Ainda não escolhido"}</dd></div><div><dt>Anexos</dt><dd>{attachments.length} selecionado(s)</dd></div></dl></div> : null}{step.key === "motivo" ? input("motivo", "Descreva o motivo", "Ex.: averiguação de situação") : null}{step.key === "local" ? input("local_abordagem", "Local da abordagem", "Rua, número ou referência") : null}{step.key === "providencia" ? <label className="guided-field"><span>O que foi feito?</span><textarea value={fields.providencia} onChange={(event) => update("providencia", event.target.value)} rows={5} autoFocus /></label> : null}{step.key === "observacoes" ? <label className="guided-field"><span>Observações</span><textarea value={fields.observacoes} onChange={(event) => update("observacoes", event.target.value)} rows={5} autoFocus /></label> : null}{step.key === "placa" ? input("placa", "Placa do veículo", "ABC1D23") : null}{step.key === "veiculo" ? <div className="guided-field-grid">{input("marca_modelo", "Marca e modelo", "Ex.: Fiat Uno")}{input("cor", "Cor", "Ex.: prata")}</div> : null}{step.key === "condutor" ? <div className="guided-field-grid">{input("condutor_nome", "Nome do condutor")}{input("condutor_cpf", "CPF do condutor")}</div> : null}<div className="guided-save-line" role="status">{saveState === "saving" || saving ? <><LoaderCircle className="spin" size={14} /> Salvando…</> : saveState === "pending" ? <><Cloud size={14} /> Alteração pendente</> : saveState === "offline" || !online ? <><CircleAlert size={14} /> Sem conexão: ainda não salvo no servidor</> : saveState === "error" ? <><CircleAlert size={14} /> Não foi possível salvar</> : saveState === "idle" ? <><Cloud size={14} /> Rascunho protegido; aguardando resposta</> : <><Save size={14} /> Salvo agora no servidor</>}</div>{error ? <p className="journey-error" role="alert"><CircleAlert size={16} /> {error}</p> : null}<div className="guided-footer"><button type="button" className="guided-exit" onClick={() => void saveAndExit()} disabled={saving}><Save size={15} /> Salvar e sair</button><div className="guided-nav">{stepIndex > 0 ? <button type="button" className="journey-secondary-button" onClick={() => void previous()} disabled={saving}><ArrowLeft size={16} /> Voltar</button> : null}{step.key === "finalizar" ? <button type="button" className="journey-primary-button" onClick={() => void finish()} disabled={saving}><Check size={16} /> Finalizar abordagem</button> : <button type="button" className="journey-primary-button" onClick={() => void next()} disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <ArrowRight size={16} />} Continuar</button>}</div></div></section></section></main>;
}
