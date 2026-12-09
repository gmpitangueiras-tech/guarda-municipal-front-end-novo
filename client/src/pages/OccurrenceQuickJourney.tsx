import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CircleAlert, Cloud, FileCheck2, LoaderCircle, Save, ShieldCheck } from "lucide-react";
import type { PerfilFuncional } from "@/lib/auth";
import OccurrenceAttachments, { type AnexoRascunho } from "@/components/occurrences/OccurrenceAttachments";
import {
  enviarAnexosOcorrencia,
  FORMAS_SOLICITACAO,
  GRAVIDADES,
  loadOfficerOptions,
  paraHorarioServidor,
  registrarOcorrencia,
  TIPOS_REGISTRO,
  type OfficerOption,
} from "@/lib/ocorrencias";
import {
  loadOccurrenceJourneyDraft,
  saveOccurrenceJourneyStep,
  startOccurrenceJourneyDraft,
  validateOccurrenceJourneyReady,
} from "@/lib/occurrenceJourneyApi";
import {
  canContinueFromStep,
  shouldOfferCompleteConversion,
  visibleStepIds,
} from "@/lib/occurrenceJourneyRules";
import type { OccurrenceAnswerKey, OccurrenceAnswers, OccurrenceStepId } from "@/lib/occurrenceJourneyContracts";
import { questionForStep } from "@/lib/occurrenceJourneyCopy";

const STEPS: OccurrenceStepId[] = ["triagem", "natureza", "relato_curto", "quando", "onde", "envolvidos", "veiculos", "providencias", "equipe", "anexos", "revisao"];
const TRIAGE_OPTIONS = [
  [FORMAS_SOLICITACAO[0], "O chamado veio pela CCO"],
  [FORMAS_SOLICITACAO[1], "Alguém procurou diretamente a Guarda"],
  [FORMAS_SOLICITACAO[2], "A equipe encontrou a situação no local"],
] as const;
const YES_NO = [[true, "Sim"], [false, "Não"]] as const;

type Props = { profile: PerfilFuncional; draftId?: string | null };
type SaveState = "idle" | "pending" | "saving" | "saved" | "offline" | "error";

function idempotencyKey(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-occurrence-quick`;
}

function display(value: unknown): string {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  return "Ainda não informado";
}

function activeProfileCanSign(profile: PerfilFuncional): boolean {
  const role = (profile.perfil ?? "").trim().toLowerCase();
  return role === "guarda" || role === "supervisor";
}

export default function OccurrenceQuickJourney({ profile, draftId: draftIdToResume = null }: Props) {
  const [answers, setAnswers] = useState<OccurrenceAnswers>({});
  const [stepIndex, setStepIndex] = useState(0);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [key] = useState(idempotencyKey);
  const [officers, setOfficers] = useState<OfficerOption[]>([]);
  const [attachments, setAttachments] = useState<AnexoRascunho[]>([]);
  const [sentAttachmentIds, setSentAttachmentIds] = useState<ReadonlySet<string>>(new Set());
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saving, setSaving] = useState(false);
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState<{ id: string; number: string | null } | null>(null);
  const [converting, setConverting] = useState(false);
  const pendingPatch = useRef<OccurrenceAnswers>({});
  const pendingStep = useRef<OccurrenceStepId>("triagem");
  const draftRef = useRef<string | null>(null);
  const versionRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const saveRef = useRef<Promise<void> | null>(null);

  const step = STEPS[stepIndex];
  const visible = useMemo(() => visibleStepIds("rapido", answers), [answers]);
  const progress = Math.round(((stepIndex + 1) / STEPS.length) * 100);
  const selectedType = TIPOS_REGISTRO.find((item) => item.valor === answers.tipo_ocorrencia)?.rotulo;
  const selectedOfficer = officers.find((item) => item.id === answers.responsavel_id);
  const selectedSupport = officers.find((item) => item.id === answers.apoio_id);

  useEffect(() => {
    void loadOfficerOptions().then(setOfficers).catch(() => setOfficers([]));
  }, []);

  useEffect(() => {
    const onlineNow = () => { setOnline(true); setSaveState((current) => current === "offline" ? "idle" : current); };
    const offlineNow = () => { setOnline(false); setSaveState("offline"); };
    window.addEventListener("online", onlineNow);
    window.addEventListener("offline", offlineNow);
    return () => { window.removeEventListener("online", onlineNow); window.removeEventListener("offline", offlineNow); };
  }, []);

  useEffect(() => {
    if (!draftIdToResume) return;
    let active = true;
    void loadOccurrenceJourneyDraft(async (name, args) => {
      const { supabase } = await import("@/lib/supabase");
      if (!supabase) throw new Error("O serviço de registro não está disponível nesta sessão.");
      const result = await supabase.rpc(name, args);
      return { data: result.data, error: result.error ? { message: result.error.message, code: result.error.code } : null };
    }, draftIdToResume).then((draft) => {
      if (!active || draft.mode !== "rapido") return;
      const nextAnswers = draft.answers ?? {};
      setAnswers(nextAnswers);
      setDraftId(draft.draftId);
      draftRef.current = draft.draftId;
      setVersion(draft.version);
      versionRef.current = draft.version;
      const target = visibleStepIds("rapido", nextAnswers).indexOf(draft.currentStep);
      setStepIndex(target >= 0 ? Math.min(target, STEPS.length - 1) : 0);
      setSaveState("saved");
    }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Não foi possível retomar este rascunho."); });
    return () => { active = false; };
  }, [draftIdToResume]);

  useEffect(() => () => { if (timerRef.current !== null) window.clearTimeout(timerRef.current); }, []);

  async function callRpc(name: string, args: Record<string, unknown>) {
    const { supabase } = await import("@/lib/supabase");
    if (!supabase) throw new Error("O serviço de registro não está disponível nesta sessão.");
    const result = await supabase.rpc(name, args);
    return { data: result.data, error: result.error ? { message: result.error.message, code: result.error.code } : null };
  }

  async function flushSave(): Promise<void> {
    if (!online) { setSaveState("offline"); throw new Error("Você está sem conexão. Reconecte-se para salvar esta resposta."); }
    const patch = pendingPatch.current;
    const stepToSave = pendingStep.current;
    if (!Object.keys(patch).length && draftRef.current) return;
    pendingPatch.current = {};
    setSaveState("saving");
    const operation = (saveRef.current ?? Promise.resolve()).catch(() => undefined).then(async () => {
      if (!draftRef.current) {
        const draft = await startOccurrenceJourneyDraft(callRpc, { mode: "rapido", idempotencyKey: key, initialAnswers: patch });
        draftRef.current = draft.draftId;
        setDraftId(draft.draftId);
        versionRef.current = draft.version;
        setVersion(draft.version);
        return;
      }
      const saved = await saveOccurrenceJourneyStep(callRpc, {
        draftId: draftRef.current,
        stepId: stepToSave,
        answersPatch: patch,
        expectedVersion: versionRef.current,
      });
      versionRef.current = saved.version;
      setVersion(saved.version);
    });
    saveRef.current = operation;
    try { await operation; setSaveState("saved"); } catch (cause) { setSaveState("error"); throw cause; } finally { if (saveRef.current === operation) saveRef.current = null; }
  }

  function scheduleSave(stepToSave: OccurrenceStepId, patch: OccurrenceAnswers) {
    pendingPatch.current = { ...pendingPatch.current, ...patch };
    pendingStep.current = stepToSave;
    if (!online) { setSaveState("offline"); return; }
    setSaveState("pending");
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => { void flushSave().catch(() => undefined); }, 500);
  }

  function update(patch: OccurrenceAnswers) {
    setAnswers((current) => ({ ...current, ...patch }));
    scheduleSave(step, patch);
    setError(null);
  }

  function validateCurrent(): boolean {
    if (step === "triagem" && !String(answers.tipo_atendimento ?? "").trim()) { setError("Escolha como este atendimento chegou até a equipe."); return false; }
    if (step === "natureza" && (!String(answers.tipo_ocorrencia ?? "").trim() || !String(answers.gravidade ?? "").trim())) { setError("Escolha a natureza e a gravidade antes de continuar."); return false; }
    if (step === "relato_curto" && String(answers.relato ?? "").trim().length < 10) { setError("Descreva o fato com pelo menos 10 caracteres."); return false; }
    if (step === "quando" && !String(answers.inicio ?? "").trim()) { setError("Informe quando o atendimento começou."); return false; }
    if (step === "onde" && !String(answers.local ?? "").trim()) { setError("Informe onde o fato aconteceu."); return false; }
    if (step === "providencias" && !String(answers.providencia ?? "").trim()) { setError("Registre o que foi feito pela equipe."); return false; }
    if (step === "equipe" && (!String(answers.responsavel_id ?? "").trim() || !String(answers.apoio_id ?? "").trim())) { setError("Escolha o GM responsável e um GM de apoio diferente."); return false; }
    if (step === "equipe" && answers.responsavel_id === answers.apoio_id) { setError("O GM de apoio precisa ser diferente do responsável."); return false; }
    return canContinueFromStep("rapido", step, answers);
  }

  async function next() {
    setError(null);
    if (!validateCurrent()) return;
    setSaving(true);
    try {
      await flushSave();
      setStepIndex((current) => Math.min(STEPS.length - 1, current + 1));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar esta resposta."); } finally { setSaving(false); }
  }

  async function previous() {
    setError(null);
    await flushSave().catch(() => undefined);
    setStepIndex((current) => Math.max(0, current - 1));
  }

  async function saveAndExit() {
    setError(null);
    setSaving(true);
    try { await flushSave(); window.location.hash = "/ocorrencias"; }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar o rascunho."); }
    finally { setSaving(false); }
  }

  async function convertToComplete() {
    setError(null);
    if (!shouldOfferCompleteConversion(answers)) return;
    setConverting(true);
    try {
      await flushSave();
      const completeDraft = await startOccurrenceJourneyDraft(callRpc, {
        mode: "completo",
        idempotencyKey: idempotencyKey(),
        initialAnswers: Object.fromEntries(Object.entries(answers).filter(([answerKey]) => answerKey !== "anexos")),
      });
      window.location.hash = `/ocorrencias/nova?modo=completo&rascunho=${encodeURIComponent(completeDraft.draftId)}`;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível abrir o BO Completo com estas respostas.");
    } finally {
      setConverting(false);
    }
  }

  async function finish() {
    setError(null);
    if (!draftRef.current) { setError("Responda as perguntas e salve o rascunho antes de finalizar."); return; }
    if (!online) { setSaveState("offline"); setError("Você está sem conexão. O BO só será finalizado após confirmação do servidor."); return; }
    setSaving(true);
    try {
      await flushSave();
      const ready = await validateOccurrenceJourneyReady(callRpc, { draftId: draftRef.current, expectedVersion: versionRef.current });
      if (!ready.ready) { setError(`Ainda falta: ${ready.missing.join(", ")}.`); return; }
      const result = await registrarOcorrencia({
        tipo_ocorrencia: String(answers.tipo_ocorrencia),
        gravidade: String(answers.gravidade) as "baixa" | "media" | "alta" | "critica",
        forma_solicitacao: String(answers.tipo_atendimento),
        local_ocorrencia: String(answers.local),
        data_hora_inicio: paraHorarioServidor(String(answers.inicio)) ?? new Date().toISOString(),
        observacoes: String(answers.relato),
        modo_criacao: "rapido",
        responsavel_id: String(answers.responsavel_id),
        apoio_id: String(answers.apoio_id),
      }, [], key);
      const pending = attachments.filter((item) => !sentAttachmentIds.has(item.id));
      if (pending.length) {
        const upload = await enviarAnexosOcorrencia({ ocorrenciaId: result.id, perfilId: profile.id, modo: "rapido", anexos: pending });
        setSentAttachmentIds((current) => new Set([...current, ...upload.enviados]));
        if (upload.falhas.length) throw new Error("O BO foi gravado, mas alguns anexos privados não foram enviados. Tente novamente sem criar outro BO.");
      }
      setFinished({ id: result.id, number: result.numero_ocorrencia });
      setSaveState("saved");
    } catch (cause) { setSaveState("error"); setError(cause instanceof Error ? cause.message : "Não foi possível finalizar o BO Rápido."); }
    finally { setSaving(false); }
  }

  if (finished) return <main className="guided-page"><section className="guided-finished" role="status"><span className="guided-finished-icon"><Check size={28} /></span><p className="journey-eyebrow">BO RÁPIDO FINALIZADO</p><h1>Está tudo registrado.</h1><p>O BO foi confirmado pelo servidor. Os anexos continuam privados e vinculados ao registro.</p><dl className="guided-summary-grid"><div><dt>Ocorrência</dt><dd>{finished.number ?? finished.id}</dd></div><div><dt>Natureza</dt><dd>{selectedType ?? display(answers.tipo_ocorrencia)}</dd></div><div><dt>GM responsável</dt><dd>{selectedOfficer?.label ?? display(answers.responsavel_id)}</dd></div></dl><div className="guided-actions"><a className="journey-secondary-button" href="#/ocorrencias?aba=complementar"><ArrowLeft size={16} /> Voltar para ocorrências</a>{shouldOfferCompleteConversion(answers) ? <button type="button" className="journey-secondary-button" onClick={() => void convertToComplete()} disabled={converting}><ArrowRight size={16} /> {converting ? "Abrindo BO Completo…" : "Complementar no BO Completo"}</button> : null}<a className="journey-primary-button" href={`#/ocorrencias/${encodeURIComponent(finished.id)}`}><FileCheck2 size={16} /> Consultar BO</a></div></section></main>;

  const input = (key: OccurrenceAnswerKey, label: string, placeholder = "") => <label className="guided-field"><span>{label}</span><input value={String(answers[key] ?? "")} onChange={(event) => update({ [key]: event.target.value })} placeholder={placeholder} autoFocus /></label>;
  const choice = (key: OccurrenceAnswerKey, options: ReadonlyArray<readonly [string, string]>) => <div className="guided-choice-grid">{options.map(([value, label]) => <label key={value} className={`guided-choice${answers[key] === value ? " is-selected" : ""}`}><input type="radio" name={key} value={value} checked={answers[key] === value} onChange={() => update({ [key]: value })} /><span>{label}</span></label>)}</div>;
  const yesNo = (key: "tem_envolvidos" | "tem_veiculo") => <div className="guided-choice-grid">{YES_NO.map(([value, label]) => <label key={label} className={`guided-choice${answers[key] === value ? " is-selected" : ""}`}><input type="radio" name={key} checked={answers[key] === value} onChange={() => update({ [key]: value, [key === "tem_envolvidos" ? "envolvidos" : "veiculos"]: value ? undefined : undefined })} /><span>{label}</span></label>)}</div>;

  return <main className="guided-page"><header className="guided-header"><a className="guided-back" href="#/ocorrencias"><ArrowLeft size={16} /> Voltar para ocorrências</a><p className="journey-eyebrow journey-eyebrow-light">JORNADA GUIADA · BO RÁPIDO</p><h1>Vamos registrar o essencial.</h1><p>Uma pergunta por vez. O rascunho é salvo enquanto você responde.</p><span className="guided-identity"><ShieldCheck size={14} /> {profile.apelido || profile.nome_completo}</span></header><section className="guided-content"><div className="guided-progress" aria-label={`Etapa ${stepIndex + 1} de ${STEPS.length}`}><span><b>{String(stepIndex + 1).padStart(2, "0")}</b> de {String(STEPS.length).padStart(2, "0")}</span><div><i style={{ width: `${progress}%` }} /></div><small>{progress}%</small></div><section className="guided-question-card" aria-labelledby="quick-question-title"><p className="journey-eyebrow">PERGUNTA {stepIndex + 1}</p><h2 id="quick-question-title">{questionForStep({ mode: "rapido", step })}</h2>{step === "triagem" ? choice("tipo_atendimento", TRIAGE_OPTIONS) : null}{step === "natureza" ? <><label className="guided-field"><span>Natureza do atendimento</span><select value={String(answers.tipo_ocorrencia ?? "")} onChange={(event) => update({ tipo_ocorrencia: event.target.value })} autoFocus><option value="">Escolha uma natureza</option>{TIPOS_REGISTRO.map((item) => <option key={item.valor} value={item.valor}>{item.rotulo}</option>)}</select></label><label className="guided-field"><span>Gravidade</span><select value={String(answers.gravidade ?? "")} onChange={(event) => update({ gravidade: event.target.value })}><option value="">Escolha a gravidade</option>{GRAVIDADES.map((item) => <option key={item.valor} value={item.valor}>{item.rotulo}</option>)}</select></label></> : null}{step === "relato_curto" ? <label className="guided-field"><span>Relato dos fatos</span><textarea rows={6} value={String(answers.relato ?? "")} onChange={(event) => update({ relato: event.target.value })} placeholder="Conte o que foi informado, observado e realizado." autoFocus /></label> : null}{step === "quando" ? <label className="guided-field"><span>Início do atendimento</span><input type="datetime-local" value={String(answers.inicio ?? "")} onChange={(event) => update({ inicio: event.target.value })} autoFocus /></label> : null}{step === "onde" ? input("local", "Local do fato", "Rua, número ou referência") : null}{step === "envolvidos" ? <><p className="guided-question-help">Se houver pessoas, os detalhes podem ser complementados depois no BO.</p>{yesNo("tem_envolvidos")}</> : null}{step === "veiculos" ? yesNo("tem_veiculo") : null}{step === "providencias" ? <label className="guided-field"><span>Providência tomada</span><textarea rows={5} value={String(answers.providencia ?? "")} onChange={(event) => update({ providencia: event.target.value })} placeholder="Registre o que a equipe fez." autoFocus /></label> : null}{step === "equipe" ? <><label className="guided-field"><span>GM responsável</span><select value={String(answers.responsavel_id ?? (activeProfileCanSign(profile) ? profile.id : ""))} onChange={(event) => update({ responsavel_id: event.target.value })} autoFocus><option value="">Escolha o GM responsável</option>{activeProfileCanSign(profile) ? <option value={profile.id}>{profile.apelido || profile.nome_completo} (você)</option> : null}{officers.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label><label className="guided-field"><span>GM de apoio</span><select value={String(answers.apoio_id ?? "")} onChange={(event) => update({ apoio_id: event.target.value })}><option value="">Escolha um GM de apoio ativo</option>{officers.filter((item) => item.id !== answers.responsavel_id).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label><p className="guided-question-help">O apoio é obrigatório, ativo e diferente do responsável.</p></> : null}{step === "anexos" ? <><p className="guided-question-help">Você pode anexar agora ou seguir sem arquivo. Os anexos ficam privados.</p><OccurrenceAttachments modo="rapido" anexos={attachments} onAdicionar={(items) => { setAttachments((current) => [...current, ...items]); update({ anexos: items.map((item) => ({ id: item.id, tipo: item.tipo })) }); }} onRemover={(id) => setAttachments((current) => current.filter((item) => item.id !== id))} enviadoIds={sentAttachmentIds} bloqueado={saving || !online} /></> : null}{step === "revisao" ? <div className="guided-final-review"><p>Confira antes de finalizar:</p><dl><div><dt>Natureza</dt><dd>{selectedType ?? display(answers.tipo_ocorrencia)}</dd></div><div><dt>Gravidade</dt><dd>{display(answers.gravidade)}</dd></div><div><dt>Local</dt><dd>{display(answers.local)}</dd></div><div><dt>GM responsável</dt><dd>{selectedOfficer?.label ?? display(answers.responsavel_id)}</dd></div><div><dt>GM de apoio</dt><dd>{selectedSupport?.label ?? display(answers.apoio_id)}</dd></div><div><dt>Anexos</dt><dd>{attachments.length ? `${attachments.length} selecionado(s)` : "Nenhum anexo"}</dd></div></dl>{shouldOfferCompleteConversion(answers) ? <div className="guided-conversion-callout"><p><strong>Quer registrar mais detalhes?</strong> As respostas preenchidas serão reaproveitadas em um novo rascunho Completo. O BO Rápido original e seus anexos não serão alterados nem duplicados.</p><button type="button" className="journey-secondary-button" onClick={() => void convertToComplete()} disabled={saving || converting}><ArrowRight size={16} /> {converting ? "Abrindo BO Completo…" : "Continuar no BO Completo"}</button></div> : null}</div> : null}<div className="guided-save-line" role="status">{saveState === "saving" || saving ? <><LoaderCircle className="spin" size={14} /> Salvando…</> : saveState === "pending" ? <><Cloud size={14} /> Alteração pendente</> : saveState === "offline" || !online ? <><CircleAlert size={14} /> Sem conexão: ainda não salvo</> : saveState === "error" ? <><CircleAlert size={14} /> Não foi possível salvar</> : saveState === "idle" ? <><Cloud size={14} /> Rascunho protegido; aguardando resposta</> : <><Save size={14} /> Salvo agora no servidor</>}</div>{error ? <p className="journey-error" role="alert"><CircleAlert size={16} /> {error}</p> : null}<div className="guided-footer"><button type="button" className="guided-exit" onClick={() => void saveAndExit()} disabled={saving}><Save size={15} /> Salvar e sair</button><div className="guided-nav">{stepIndex > 0 ? <button type="button" className="journey-secondary-button" onClick={() => void previous()} disabled={saving}><ArrowLeft size={16} /> Voltar</button> : null}{step === "revisao" ? <button type="button" className="journey-primary-button" onClick={() => void finish()} disabled={saving}><Check size={16} /> Finalizar BO Rápido</button> : <button type="button" className="journey-primary-button" onClick={() => void next()} disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <ArrowRight size={16} />} Continuar</button>}</div></div></section></section></main>;
}
