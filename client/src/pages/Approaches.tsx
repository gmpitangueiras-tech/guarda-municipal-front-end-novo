import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CarFront, CalendarDays, Check, ChevronDown, ClipboardCheck, ClipboardList, FileAudio, FileVideo, LoaderCircle, MapPin, Paperclip, RefreshCw, RotateCcw, Search, ShieldCheck, UserRound, UsersRound, X } from "lucide-react";
import PrivateRecordThumbnail from "@/components/PrivateRecordThumbnail";
import type { PerfilFuncional } from "@/lib/auth";
import { APPROACH_FILTERS_EMPTY, converterAbordagemEmOcorrencia, finalizarAbordagem, loadApproaches, solicitarRetificacao, type ApproachConversionInput, type ApproachFilters, type ApproachItem, type ApproachKind, type ApproachMedia, type ApproachRectificationFields } from "@/lib/abordagens";
import { FORMAS_SOLICITACAO, GRAVIDADES, loadOfficerOptions, TIPOS_REGISTRO, type OfficerOption } from "@/lib/ocorrencias";
import { CONVERSION_STATUS_LABEL, ORIGEM_LABEL, conversionFieldOrigin, conversionInputFromDraft, loadApproachConversionDraft, type ApproachConversionDraft, type ConversionFieldKey, type ConversionOrigin, type ConversionStatus } from "@/lib/approachConversion";
import { supabase } from "@/lib/supabase";

const PAGE_SIZE = 18;
const roleLabel = (role: string | null) => role === "administrador" || role === "admin" ? "Administrador" : role === "supervisor" ? "Supervisor" : "Guarda Municipal";
const label = (value: string | null | undefined, fallback = "Não informado") => value?.trim() || fallback;
const date = (value: string | null | undefined, withTime = true) => value ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", ...(withTime ? { timeStyle: "short" as const } : {}) }).format(new Date(value.replace(" ", "T"))) : "Não informado";
const dateTimeInput = (value: string | null | undefined) => value ? value.replace(" ", "T").slice(0, 16) : "";
const titleFor = (item: ApproachItem) => item.kind === "pessoas" ? label(item.pessoa?.nome, "Pessoa não identificada") : label(item.veiculo?.placa, "Veículo sem placa");
const subtitleFor = (item: ApproachItem) => item.kind === "pessoas" ? item.pessoa?.alcunha || item.pessoa?.rg || "Abordagem de pessoa" : [item.veiculo?.marca_modelo, item.veiculo?.cor].filter(Boolean).join(" · ") || "Abordagem de veículo";
const statusText = (value: string | null) => ({ ativa: "Em atendimento", encerrada: "Encerrada", finalizada: "Finalizada", cancelada: "Cancelada" }[value ?? ""] ?? label(value));
const regularizationText = (value: string | null) => ({ pendente: "Regularização pendente", regularizado: "Regularizada", concluido: "Concluída" }[value ?? ""] ?? label(value));

function Badge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: string }) { return <span className={`approach-badge is-${tone}`}>{children}</span>; }

function ApproachMediaPlayer({ media }: { media: ApproachMedia }) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const mime = (media.mime_type ?? "").toLowerCase();
  const isVideo = media.tipo === "video" || mime === "video/mp4";
  const isAudio = media.tipo === "audio" || mime === "audio/mpeg";
  const isImage = media.tipo === "image" || mime.startsWith("image/");
  const isPdf = media.tipo === "document" || mime === "application/pdf";
  useEffect(() => {
    let active = true;
    setLoading(true); setFailed(false); setUrl(null);
    void (async () => {
      if (!supabase) throw new Error("Serviço indisponível");
      const { data, error } = await supabase.storage.from("anexos").createSignedUrl(media.url, 300);
      if (error || !data?.signedUrl) throw error ?? new Error("Arquivo indisponível");
      if (active) { setUrl(data.signedUrl); setLoading(false); }
    })().catch(() => { if (active) { setFailed(true); setLoading(false); } });
    return () => { active = false; };
  }, [media.url]);
  return <article className="approach-media-item"><header><span>{isAudio ? <FileAudio size={16} /> : isVideo ? <FileVideo size={16} /> : <Paperclip size={16} />}</span><strong title={media.nome}>{media.nome}</strong></header>{loading ? <p className="approach-media-state">Carregando mídia privada…</p> : failed || !url ? <p className="approach-media-state is-error">Não foi possível abrir este anexo.</p> : isVideo ? <video className="approach-media-video" src={url} controls playsInline preload="metadata">Seu navegador não pode reproduzir este vídeo.</video> : isAudio ? <audio className="approach-media-audio" src={url} controls preload="metadata">Seu navegador não pode reproduzir este áudio.</audio> : isImage ? <img className="approach-media-image" src={url} alt={media.nome} /> : isPdf ? <a className="approach-media-open" href={url} target="_blank" rel="noreferrer">Abrir PDF protegido</a> : <a className="approach-media-open" href={url} target="_blank" rel="noreferrer">Abrir anexo</a>}</article>;
}

function ConversionFieldShell({ label, origin, children }: { label: string; origin: ConversionOrigin | null; children: React.ReactNode }) {
  return <label className={`approach-action-field${origin && origin !== "abordagem" ? " is-pending" : ""}`}><span className="approach-action-label">{label}{origin ? <em className={`approach-origin is-${origin}`}>{ORIGEM_LABEL[origin]}</em> : null}</span>{children}</label>;
}

function ConversionReview({ item, conversion, draft, officers, loading, error, busy, onChange, onSubmit, onClose }: { item: ApproachItem; conversion: ApproachConversionInput; draft: ApproachConversionDraft | null; officers: OfficerOption[]; loading: boolean; error: string | null; busy: boolean; onChange: (key: keyof ApproachConversionInput, value: string) => void; onSubmit: (event: React.FormEvent) => void; onClose: () => void }) {
  const blocked = Boolean(draft && !draft.pode_converter);
  const origin = (key: ConversionFieldKey) => draft ? conversionFieldOrigin(draft, key) : null;
  const value = (key: keyof ApproachConversionInput) => conversion[key] ?? "";
  const pending = draft?.campos.filter((campo) => draft.pendentes.includes(campo.chave)) ?? [];
  const responsibleId = draft?.equipe.find((member) => member.papel === "responsavel")?.id ?? item.criado_por;
  const supportOptions = new Map<string, string>();
  officers.filter((officer) => officer.id !== responsibleId).forEach((officer) => supportOptions.set(officer.id, officer.label));
  draft?.equipe.forEach((member) => {
    if (member.id === responsibleId || supportOptions.has(member.id)) return;
    const name = member.nome?.trim() || "GM de apoio atual";
    supportOptions.set(member.id, `${/^GM\s/i.test(name) ? name : `GM ${name}`}${member.matricula ? ` · Mat. ${member.matricula}` : ""}`);
  });
  if (item.guarda_apoio_id && item.guarda_apoio_id !== responsibleId && !supportOptions.has(item.guarda_apoio_id)) supportOptions.set(item.guarda_apoio_id, `GM de apoio atual${item.supportName ? ` · ${item.supportName}` : ""}`);
  const supportChoices = [...supportOptions.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR")).map(([id, optionLabel]) => ({ id, label: optionLabel }));
  const input = (key: keyof ApproachConversionInput, title: string, multiline = false) => <ConversionFieldShell label={title} origin={origin(key as ConversionFieldKey)}>{multiline ? <textarea value={value(key)} onChange={(event) => onChange(key, event.target.value)} rows={4} required /> : <input type={key === "data_hora_inicio" || key === "data_hora_encerramento" ? "datetime-local" : "text"} value={value(key)} onChange={(event) => onChange(key, event.target.value)} required={key === "local_ocorrencia"} />}</ConversionFieldShell>;
  return <form className="approach-rectification approach-conversion" onSubmit={onSubmit}>
    <div className="approach-rectification-head"><div><h3>Revisar conversão em ocorrência</h3><p>O mapeamento é definido no servidor: o que é reaproveitado da abordagem, o que recebe valor padrão e o que precisa ser preenchido aqui.</p></div><button type="button" className="approach-close" onClick={onClose} aria-label="Fechar revisão"><X size={17} /></button></div>
    {loading ? <p className="approach-conversion-note">Consultando o mapeamento no servidor…</p> : null}
    {error ? <p className="approach-conversion-note is-error">{error}</p> : null}
    <div className="approach-conversion-source">
      <strong>{draft ? `${draft.referencia} · ${draft.abordagem.titulo}` : titleFor(item)}</strong>
      <span>{draft?.abordagem.subtitulo || subtitleFor(item)}</span>
      <span>{label(draft?.abordagem.local ?? item.local_abordagem)} · {date(draft?.abordagem.inicio ?? item.data_hora_inicio)}</span>
      <span>Equipe: {label(draft?.abordagem.responsavel ?? item.creatorName)}{(draft?.abordagem.apoio ?? item.supportName) ? ` · Apoio: ${draft?.abordagem.apoio ?? item.supportName}` : ""}</span>
      {draft ? <span className={`approach-conversion-status is-${draft.status}`}>{CONVERSION_STATUS_LABEL[draft.status]}</span> : null}
      {draft?.motivo ? <span>{draft.motivo}</span> : null}
      {draft && draft.anexos_quantidade > 0 ? <span>{draft.anexos_quantidade} anexo(s) privado(s) continuam vinculados à abordagem.</span> : null}
    </div>
    {blocked ? <p className="approach-conversion-note">{draft?.motivo ?? "A conversão não está disponível para este registro."}</p> : null}
    {!blocked ? <>
      {draft && draft.campos.length ? <ul className="approach-conversion-mapping" aria-label="Mapeamento dos campos">{draft.campos.map((campo) => <li key={campo.chave}><span>{campo.rotulo}</span><b className={`approach-origin is-${campo.origem}`}>{ORIGEM_LABEL[campo.origem]}</b></li>)}</ul> : null}
      <div className="approach-rectification-grid">
        <ConversionFieldShell label="Tipo da ocorrência" origin={origin("tipo_ocorrencia")}><select value={value("tipo_ocorrencia")} onChange={(event) => onChange("tipo_ocorrencia", event.target.value)} required>{TIPOS_REGISTRO.map((option) => <option key={option.valor} value={option.valor}>{option.rotulo}</option>)}</select></ConversionFieldShell>
        <ConversionFieldShell label="Gravidade" origin={origin("gravidade")}><select value={value("gravidade")} onChange={(event) => onChange("gravidade", event.target.value)} required>{GRAVIDADES.map((option) => <option key={option.valor} value={option.valor}>{option.rotulo}</option>)}</select></ConversionFieldShell>
        <ConversionFieldShell label="Forma de solicitação" origin={origin("forma_solicitacao")}><select value={value("forma_solicitacao")} onChange={(event) => onChange("forma_solicitacao", event.target.value)} required>{FORMAS_SOLICITACAO.map((option) => <option key={option} value={option}>{option}</option>)}</select></ConversionFieldShell>
        <ConversionFieldShell label="GM de apoio" origin={origin("apoio_id")}><select value={value("apoio_id")} onChange={(event) => onChange("apoio_id", event.target.value)} required><option value="">Selecione um GM ativo</option>{supportChoices.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></ConversionFieldShell>
        {input("local_ocorrencia", "Local da ocorrência")}
        {input("sub_tipo_ocorrencia", "Subtipo (opcional)")}
        {input("relato", "Relato da ocorrência", true)}
        {input("data_hora_inicio", "Início")}
        {input("data_hora_encerramento", "Encerramento")}
      </div>
      {!supportChoices.length ? <p className="approach-conversion-note is-error">Não há GM ativo distinto do responsável disponível para compor a equipe da ocorrência.</p> : <p className="approach-conversion-note">O GM responsável permanece o mesmo da abordagem. Selecione ou confirme outro GM ativo como apoio; a equipe será validada novamente pelo servidor.</p>}
      {draft?.identificacao ? <details className="approach-conversion-identification"><summary>Dados complementares que irão para a ocorrência</summary><pre>{draft.identificacao}</pre></details> : null}
      {pending.length ? <p className="approach-conversion-note">Confirme ou ajuste antes de gravar: {pending.map((campo) => campo.rotulo).join(", ")}.</p> : null}
      <p className="approach-conversion-note">A conversão não apaga a abordagem. A ocorrência é criada como pendente de revisão, vinculada por UUID, e os anexos continuam no bucket privado, sem URL pública.</p>
      <div className="approach-rectification-footer"><button type="button" className="approach-action-cancel" onClick={onClose}>Cancelar</button><button type="submit" className="approach-action-button is-convert" disabled={busy || loading || !supportChoices.length || !value("apoio_id") || value("apoio_id") === responsibleId}><ArrowRight size={16} /> Continuar para confirmação</button></div>
    </> : null}
  </form>;
}

function ConversionConfirmation({ item, conversion, draft, officers, busy, error, onBack, onConfirm, onClose }: { item: ApproachItem; conversion: ApproachConversionInput; draft: ApproachConversionDraft | null; officers: OfficerOption[]; busy: boolean; error: string | null; onBack: () => void; onConfirm: () => void; onClose: () => void }) {
  const supportMember = draft?.equipe.find((member) => member.id === conversion.apoio_id);
  const supportOption = officers.find((officer) => officer.id === conversion.apoio_id);
  const supportName = supportOption?.label ?? (supportMember?.nome ? `${/^GM\s/i.test(supportMember.nome) ? "" : "GM "}${supportMember.nome}${supportMember.matricula ? ` · Mat. ${supportMember.matricula}` : ""}` : item.supportName);
  const responsibleName = draft?.abordagem.responsavel ?? item.creatorName;
  const typeLabel = TIPOS_REGISTRO.find((option) => option.valor === conversion.tipo_ocorrencia)?.rotulo ?? conversion.tipo_ocorrencia;
  const gravityLabel = GRAVIDADES.find((option) => option.valor === conversion.gravidade)?.rotulo ?? conversion.gravidade;
  return <section className="approach-rectification approach-conversion" aria-labelledby="approach-conversion-confirmation-title">
    <div className="approach-rectification-head"><div><h3 id="approach-conversion-confirmation-title">Confirme a criação da ocorrência</h3><p>Confira o resumo final. Nenhum registro será criado até você confirmar abaixo.</p></div><button type="button" className="approach-close" onClick={onClose} aria-label="Fechar confirmação"><X size={17} /></button></div>
    <div className="approach-conversion-source"><strong>{draft ? `${draft.referencia} · ${draft.abordagem.titulo}` : titleFor(item)}</strong><span>Esta ocorrência ficará vinculada à abordagem de origem.</span></div>
    <dl className="approach-confirmation-grid">
      <div><dt>Tipo da ocorrência</dt><dd>{label(typeLabel)}</dd></div>
      {conversion.sub_tipo_ocorrencia?.trim() ? <div><dt>Subtipo</dt><dd>{conversion.sub_tipo_ocorrencia}</dd></div> : null}
      <div><dt>Gravidade</dt><dd>{label(gravityLabel)}</dd></div>
      <div><dt>Forma de solicitação</dt><dd>{label(conversion.forma_solicitacao)}</dd></div>
      <div><dt>GM responsável</dt><dd>{label(responsibleName)}</dd></div>
      <div><dt>GM de apoio</dt><dd>{label(supportName)}</dd></div>
      <div><dt>Local</dt><dd>{label(conversion.local_ocorrencia)}</dd></div>
      <div><dt>Início</dt><dd>{date(conversion.data_hora_inicio)}</dd></div>
      <div><dt>Encerramento</dt><dd>{date(conversion.data_hora_encerramento)}</dd></div>
      {draft?.identificacao?.trim() ? <div className="is-wide"><dt>Identificação vinculada à abordagem</dt><dd className="is-report">{draft.identificacao}</dd></div> : null}
      <div className="is-wide"><dt>Relato</dt><dd className="is-report">{label(conversion.relato)}</dd></div>
    </dl>
    {error ? <p className="approach-conversion-note is-error" role="alert">{error}</p> : null}
    <p className="approach-conversion-note">Ao confirmar, será criada uma ocorrência pendente de revisão. A abordagem original e seus anexos privados serão preservados.</p>
    <div className="approach-rectification-footer"><button type="button" className="approach-action-cancel" onClick={onBack} disabled={busy}>Voltar à revisão</button><button type="button" className="approach-action-button is-convert" onClick={onConfirm} disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />} Confirmar e criar ocorrência</button></div>
  </section>;
}

function Detail({ item, profile, onClose, onChanged }: { item: ApproachItem; profile: PerfilFuncional; onClose: () => void; onChanged: () => void }) {
  const isPerson = item.kind === "pessoas";
  const [busy, setBusy] = useState<"finalizar" | "retificar" | "converter" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [rectifying, setRectifying] = useState(false);
  const [converting, setConverting] = useState(false);
  const [confirmingConversion, setConfirmingConversion] = useState(false);
  const [conversionResult, setConversionResult] = useState<string | null>(null);
  const [conversionError, setConversionError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ApproachConversionDraft | null>(null);
  const [conversionOfficers, setConversionOfficers] = useState<OfficerOption[]>([]);
  const [draftLoading, setDraftLoading] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [justification, setJustification] = useState("");
  const [fields, setFields] = useState<ApproachRectificationFields>(() => isPerson ? { nome: item.pessoa?.nome ?? "", alcunha: item.pessoa?.alcunha ?? "", cpf: item.pessoa?.cpf ?? "", rg: item.pessoa?.rg ?? "", caracteristicas_fisicas: item.pessoa?.caracteristicas_fisicas ?? "", vestimentas: item.pessoa?.vestimentas ?? "", local_abordagem: item.local_abordagem ?? "", motivo: item.motivo ?? "", observacoes: item.observacoes ?? "", data_hora_inicio: item.data_hora_inicio ?? "", data_hora_encerramento: item.data_hora_encerramento ?? "" } : { placa: item.veiculo?.placa ?? "", marca_modelo: item.veiculo?.marca_modelo ?? "", cor: item.veiculo?.cor ?? "", condutor_nome: item.veiculo?.condutor_nome ?? "", condutor_cpf: item.veiculo?.condutor_cpf ?? "", local_abordagem: item.local_abordagem ?? "", motivo: item.motivo ?? "", observacoes: item.observacoes ?? "", data_hora_inicio: item.data_hora_inicio ?? "", data_hora_encerramento: item.data_hora_encerramento ?? "" });
  const [conversion, setConversion] = useState<ApproachConversionInput>(() => ({ tipo_ocorrencia: "outro", gravidade: "media", forma_solicitacao: "Diretamente com a Guarda Municipal", relato: [item.motivo, item.observacoes].filter(Boolean).join("\n\n") || "Atendimento originado de abordagem operacional.", local_ocorrencia: item.local_abordagem ?? "", data_hora_inicio: dateTimeInput(item.data_hora_inicio), data_hora_encerramento: dateTimeInput(item.data_hora_encerramento), apoio_id: item.guarda_apoio_id ?? "" }));
  const hasConversionPermission = profile.perfil === "supervisor" || profile.perfil === "administrador" || item.criado_por === profile.id;
  const linkedOccurrenceId = conversionResult ?? item.ocorrencia_id ?? (draft?.status === "realizada" ? draft.ocorrencia_id : null);
  const localConversionReason = !hasConversionPermission ? "Conversão restrita ao GM responsável ou à supervisão." : item.status_retificacao === "pending_rectification" ? "Conversão indisponível: a abordagem possui retificação pendente de análise." : item.status_abordagem === "cancelada" || item.esta_ativa === false ? "Conversão indisponível: abordagem cancelada ou inativa." : item.status_abordagem !== "finalizada" && item.status_abordagem !== "encerrada" ? "A conversão fica disponível depois de finalizar a abordagem." : null;
  const conversionStatus: ConversionStatus = linkedOccurrenceId || draft?.status === "realizada" ? "realizada" : draft && (!draft.pode_converter || draft.status === "indisponivel") ? "indisponivel" : draft?.status ?? (localConversionReason ? "indisponivel" : "disponivel");
  const conversionReason = conversionStatus === "realizada" ? "A abordagem já possui uma ocorrência vinculada. Novas conversões estão bloqueadas." : conversionStatus === "indisponivel" ? (draft && (!draft.pode_converter || draft.status === "indisponivel") ? draft.motivo : null) ?? localConversionReason ?? "A conversão não está disponível para este registro." : null;
  const canConvert = conversionStatus === "disponivel";
  const conversionHint = conversionReason;
  const canRectify = (profile.perfil === "supervisor" || profile.perfil === "administrador" || item.criado_por === profile.id) && item.status_retificacao !== "pending_rectification" && (item.status_abordagem === "finalizada" || item.status_abordagem === "encerrada");
  const updateField = (key: keyof ApproachRectificationFields, value: string) => setFields((current) => ({ ...current, [key]: value }));
  const updateConversion = (key: keyof ApproachConversionInput, value: string) => setConversion((current) => ({ ...current, [key]: value }));
  async function finish() { if (!window.confirm("Finalizar esta abordagem? Depois disso, o registro não poderá voltar para atendimento.")) return; setBusy("finalizar"); setMessage(null); try { await finalizarAbordagem({ id: item.id, kind: item.kind }); setMessage("Abordagem finalizada com sucesso."); onChanged(); } catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível finalizar a abordagem."); } finally { setBusy(null); } }
  async function requestRectification(event: React.FormEvent) { event.preventDefault(); if (justification.trim().length < 10) { setMessage("A justificativa deve ter pelo menos 10 caracteres."); return; } setBusy("retificar"); setMessage(null); try { await solicitarRetificacao({ id: item.id, kind: item.kind, profileId: profile.id, fields, justificativa: justification }); setMessage("Solicitação enviada para análise da supervisão."); setRectifying(false); onChanged(); } catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível solicitar a retificação."); } finally { setBusy(null); } }
  async function openConversion() { if (converting) { setConverting(false); setConfirmingConversion(false); return; } setConverting(true); setConfirmingConversion(false); setConversionError(null); setDraftLoading(true); setDraftError(null); setDraft(null); try { const [next, officers] = await Promise.all([loadApproachConversionDraft(item.kind, item.id), loadOfficerOptions()]); setDraft(next); setConversionOfficers(officers); if (next) setConversion((current) => { const mapped = conversionInputFromDraft(next); return { ...current, ...mapped, apoio_id: mapped.apoio_id ?? current.apoio_id ?? "" }; }); } catch (cause) { setDraftError(cause instanceof Error ? cause.message : "Não foi possível consultar o mapeamento da conversão."); } finally { setDraftLoading(false); } }
  function continuarParaConfirmacao(event: React.FormEvent) { event.preventDefault(); setConversionError(null); if (draft && !draft.pode_converter) { setConversionError(draft.motivo ?? "A conversão não está disponível para este registro."); return; } if (conversion.relato.trim().length < 10) { setConversionError("O relato precisa ter pelo menos 10 caracteres."); return; } const responsibleId = draft?.equipe.find((member) => member.papel === "responsavel")?.id ?? item.criado_por; if (!conversion.apoio_id || conversion.apoio_id === responsibleId) { setConversionError("Selecione um GM de apoio ativo diferente do responsável."); return; } setConfirmingConversion(true); }
  async function confirmarConversao() { if (draft && !draft.pode_converter) { setConversionError(draft.motivo ?? "A conversão não está disponível para este registro."); return; } if (conversion.relato.trim().length < 10 || !conversion.apoio_id) { setConversionError("Revise o relato e a equipe antes de confirmar."); setConfirmingConversion(false); return; } setBusy("converter"); setConversionError(null); setMessage(null); try { const result = await converterAbordagemEmOcorrencia({ id: item.id, kind: item.kind, dados: conversion }); setConversionResult(result.ocorrencia_id); setDraft((current) => current ? { ...current, status: "realizada", pode_converter: false, ocorrencia_id: result.ocorrencia_id, motivo: "Ocorrência criada e vinculada a esta abordagem." } : current); setMessage("Ocorrência criada. Revise e complemente o registro na Central de Ocorrências."); setConverting(false); setConfirmingConversion(false); onChanged(); } catch (error) { setConversionError(error instanceof Error ? error.message : "Não foi possível converter a abordagem."); } finally { setBusy(null); } }
  const field = (key: keyof ApproachRectificationFields, title: string, multiline = false) => <label className="approach-action-field">{title}{multiline ? <textarea value={fields[key] ?? ""} onChange={(event) => updateField(key, event.target.value)} rows={3} /> : <input value={fields[key] ?? ""} onChange={(event) => updateField(key, event.target.value)} />}</label>;
  const conversionField = (key: keyof ApproachConversionInput, title: string, multiline = false) => <label className="approach-action-field">{title}{multiline ? <textarea value={conversion[key] ?? ""} onChange={(event) => updateConversion(key, event.target.value)} rows={4} required /> : <input type={key === "data_hora_inicio" || key === "data_hora_encerramento" ? "datetime-local" : "text"} value={conversion[key] ?? ""} onChange={(event) => updateConversion(key, event.target.value)} required={key === "local_ocorrencia"} />}</label>;
  return <div className="approach-backdrop" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="approach-detail" role="dialog" aria-modal="true" aria-labelledby="approach-detail-title">
      <header className="approach-detail-head"><div><p className="dashboard-eyebrow">CONSULTA OPERACIONAL · {isPerson ? "PESSOA" : "VEÍCULO"}</p><h2 id="approach-detail-title">{titleFor(item)}</h2><p>{subtitleFor(item)}</p></div><button className="approach-close" type="button" onClick={onClose} aria-label="Fechar detalhes"><X size={19} /></button></header>
      <div className="approach-detail-badges"><Badge tone={item.status_abordagem === "ativa" ? "active" : "neutral"}>{statusText(item.status_abordagem)}</Badge><Badge tone={item.status_regularizacao === "pendente" ? "warning" : "success"}>{regularizationText(item.status_regularizacao)}</Badge>{item.status_retificacao !== "normal" ? <Badge tone="warning">{label(item.status_retificacao)}</Badge> : null}</div>
      <section className="approach-actions" aria-label="Ações operacionais"><div><h3>Ações do registro</h3><p>As permissões são verificadas novamente pelo Supabase no momento da gravação.</p></div><div className="approach-action-buttons">{item.status_abordagem === "ativa" ? <button type="button" className="approach-action-button is-primary" onClick={() => void finish()} disabled={Boolean(busy)}>{busy === "finalizar" ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />} Finalizar abordagem</button> : null}{canRectify ? <button type="button" className="approach-action-button is-secondary" onClick={() => setRectifying((current) => !current)} disabled={Boolean(busy)}><RotateCcw size={16} /> Solicitar retificação</button> : null}{canConvert ? <button type="button" className="approach-action-button is-convert" onClick={() => void openConversion()} disabled={Boolean(busy)}><ClipboardList size={16} /> Converter em ocorrência</button> : null}{item.ocorrencia_id ? <Badge tone="success">Ocorrência vinculada</Badge> : null}</div>{conversionHint ? <p className="approach-action-hint">{conversionHint}</p> : null}{message ? <p className="approach-action-message" role="status">{message}</p> : null}{conversionResult ? <a className="approach-conversion-link" href={`#/ocorrencias/${encodeURIComponent(conversionResult)}`}>Abrir ocorrência criada <ArrowRight size={14} /></a> : null}</section>
      <div className={`approach-conversion-state is-${conversionStatus}`} role="status" aria-live="polite"><span className={`approach-conversion-status is-${conversionStatus}`}>{CONVERSION_STATUS_LABEL[conversionStatus]}</span>{linkedOccurrenceId && !conversionResult ? <a className="approach-conversion-link" href={`#/ocorrencias/${encodeURIComponent(linkedOccurrenceId)}`}>Abrir ocorrência vinculada <ArrowRight size={14} /></a> : null}</div>
      {converting ? confirmingConversion ? <ConversionConfirmation item={item} conversion={conversion} draft={draft} officers={conversionOfficers} busy={busy === "converter"} error={conversionError} onBack={() => { setConfirmingConversion(false); setConversionError(null); }} onConfirm={() => void confirmarConversao()} onClose={() => { setConverting(false); setConfirmingConversion(false); }} /> : <ConversionReview item={item} conversion={conversion} draft={draft} officers={conversionOfficers} loading={draftLoading} error={draftError ?? conversionError} busy={busy === "converter"} onChange={updateConversion} onSubmit={continuarParaConfirmacao} onClose={() => { setConverting(false); setConfirmingConversion(false); }} /> : null}
      {rectifying ? <form className="approach-rectification" onSubmit={(event) => void requestRectification(event)}><div className="approach-rectification-head"><div><h3>Solicitar retificação</h3><p>Altere somente o que precisa ser corrigido. A versão original será preservada.</p></div><button type="button" className="approach-close" onClick={() => setRectifying(false)} aria-label="Fechar retificação"><X size={17} /></button></div><div className="approach-rectification-grid">{isPerson ? <>{field("nome", "Nome")}{field("alcunha", "Alcunha")}{field("cpf", "CPF")}{field("rg", "RG")}{field("caracteristicas_fisicas", "Características físicas", true)}{field("vestimentas", "Vestimentas", true)}</> : <>{field("placa", "Placa")}{field("marca_modelo", "Marca e modelo")}{field("cor", "Cor")}{field("condutor_nome", "Nome do condutor")}{field("condutor_cpf", "CPF do condutor")}</>}{field("local_abordagem", "Local")}{field("motivo", "Motivo", true)}{field("observacoes", "Observações", true)}{field("data_hora_inicio", "Início")}{field("data_hora_encerramento", "Encerramento")}</div><label className="approach-action-field is-wide">Justificativa obrigatória<textarea value={justification} onChange={(event) => setJustification(event.target.value)} rows={4} minLength={10} placeholder="Explique o motivo da correção (mínimo 10 caracteres)." required /></label><div className="approach-rectification-footer"><button type="button" className="approach-action-cancel" onClick={() => setRectifying(false)}>Cancelar</button><button type="submit" className="approach-action-button is-primary" disabled={busy === "retificar"}>{busy === "retificar" ? <LoaderCircle className="spin" size={16} /> : <RotateCcw size={16} />} Enviar solicitação</button></div></form> : null}
      <div className="approach-detail-grid">
        <section><h3>Identificação</h3>{isPerson ? <><Line title="Nome" value={item.pessoa?.nome} /><Line title="Alcunha" value={item.pessoa?.alcunha} /><Line title="CPF" value={item.pessoa?.cpf} /><Line title="RG" value={item.pessoa?.rg} /><Line title="Características físicas" value={item.pessoa?.caracteristicas_fisicas} /><Line title="Vestimentas" value={item.pessoa?.vestimentas} /></> : <><Line title="Placa" value={item.veiculo?.placa} /><Line title="Marca e modelo" value={item.veiculo?.marca_modelo} /><Line title="Cor" value={item.veiculo?.cor} /><Line title="Condutor" value={item.veiculo?.condutor_nome} /><Line title="CPF do condutor" value={item.veiculo?.condutor_cpf} /><Line title="Identificação" value={item.identificacao_status} /></>}</section>
        <section><h3>Atendimento</h3><Line title="Início" value={date(item.data_hora_inicio)} /><Line title="Encerramento" value={date(item.data_hora_encerramento)} /><Line title="Tipo" value={item.tipo_abordagem} /><Line title="Atendimento" value={item.tipo_atendimento} /><Line title="Fase" value={item.fase} /><Line title="Motivo" value={item.motivo} /><Line title="Providência" value={item.providencia} /></section>
        <section><h3>Local e equipe</h3><Line title="Local" value={item.local_abordagem} /><Line title="Coordenadas" value={item.local_abordagem && item.id ? "Registradas no atendimento" : null} /><Line title="GM responsável" value={item.creatorName} /><Line title="GM de apoio" value={item.supportName} /><Line title="Registrado em" value={date(item.criado_em)} /></section>
        <section><h3>Regularização</h3><Line title="Prazo" value={item.tem_prazo ? date(item.prazo_data, false) : "Sem prazo"} /><Line title="Situação do prazo" value={item.prazo_vencido ? "Vencido" : item.tem_prazo ? "Dentro do prazo" : null} /><Line title="Reincidências" value={item.reincidencia_count === null ? null : String(item.reincidencia_count)} /><Line title="Versão" value={item.numero_versao === null ? null : String(item.numero_versao)} /></section>
      </div>
      {item.descricao_identificacao || item.observacoes ? <section className="approach-detail-note"><h3>Observações</h3><p>{item.descricao_identificacao || item.observacoes}</p></section> : null}
      {item.attachments.length ? <section className="approach-detail-media"><h3><Paperclip size={16} /> Anexos privados ({item.attachments.length})</h3><div className="approach-media-list">{item.attachments.map((media) => <ApproachMediaPlayer key={media.url} media={media} />)}</div><p>Os players usam uma autorização temporária e não criam URLs públicas.</p></section> : null}
      <p className="approach-privacy"><ShieldCheck size={16} /> Consulta protegida pelo perfil ativo. Dados pessoais e anexos não são expostos em URL pública.</p>
    </section>
  </div>;
}
function Line({ title, value }: { title: string; value: string | null | undefined }) { return value ? <div className="approach-line"><span>{title}</span><strong>{value}</strong></div> : null; }

function Card({ item, onOpen }: { item: ApproachItem; onOpen: () => void }) {
  const isPerson = item.kind === "pessoas";
  return <li><button className="approach-card" type="button" onClick={onOpen}><span className="approach-art"><PrivateRecordThumbnail photo={item.photo} fallback={isPerson ? <UserRound size={21} /> : <CarFront size={21} />} /></span><span className="approach-card-copy"><span className="approach-card-title"><strong>{titleFor(item)}</strong><small>{subtitleFor(item)}</small></span><span className="approach-card-badges"><Badge tone={item.status_abordagem === "ativa" ? "active" : "neutral"}>{statusText(item.status_abordagem)}</Badge>{item.status_regularizacao === "pendente" ? <Badge tone="warning">Pendente</Badge> : null}</span><span className="approach-card-meta"><CalendarDays size={14} />{date(item.data_hora_inicio)}<MapPin size={14} />{label(item.local_abordagem, "Local não informado")}</span><span className="approach-card-team"><UserRound size={13} />{label(item.creatorName)}{item.supportName ? <><UsersRound size={13} />Apoio: {item.supportName}</> : null}</span></span><ChevronDown className="approach-card-arrow" size={18} /></button></li>;
}

export default function Approaches({ profile }: { profile: PerfilFuncional }) {
  const [kind, setKind] = useState<ApproachKind>(() => new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("tipo") === "veiculos" ? "veiculos" : "pessoas");
  const [filters, setFilters] = useState<ApproachFilters>(APPROACH_FILTERS_EMPTY);
  const [items, setItems] = useState<ApproachItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<ApproachItem | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState("");
  const queryDetailHandled = useRef(false);

  const load = useCallback(async (nextPage = 0, append = false) => { setLoading(true); setError(null); try { const result = await loadApproaches(filters, nextPage); setItems((current) => append ? [...current, ...result.items] : result.items); setTotal(result.total); setPage(nextPage); } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível carregar as abordagens."); } finally { setLoading(false); } }, [filters]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (queryDetailHandled.current || !items.length) return;
    const query = new URLSearchParams(window.location.hash.split("?")[1] ?? "");
    const id = query.get("id");
    if (!id) { queryDetailHandled.current = true; return; }
    const match = items.find((item) => item.id === id);
    if (match) setDetail(match);
    queryDetailHandled.current = true;
  }, [items]);
  const visibleItems = useMemo(() => items.filter((item) => item.kind === kind), [items, kind]);
  const peopleCount = items.filter((item) => item.kind === "pessoas").length;
  const vehicleCount = items.filter((item) => item.kind === "veiculos").length;
  function changeFilter(patch: Partial<ApproachFilters>) { setFilters((current) => ({ ...current, ...patch })); }
  function submitSearch(event: React.FormEvent) { event.preventDefault(); changeFilter({ busca: searchDraft }); }
  return <main className="approaches-page"><section className="approaches-hero"><div><p className="dashboard-eyebrow">CENTRAL OPERACIONAL</p><h1>Pessoas e veículos</h1><p>Consulte abordagens com segurança, por tipo, situação e período. A visualização respeita as permissões do seu perfil.</p></div><div className="approaches-hero-actions"><div className="approaches-hero-role"><ShieldCheck size={17} /><span>{roleLabel(profile.perfil)}<small>acesso protegido</small></span></div><a className="approaches-new-link" href={`#/abordagens/nova?tipo=${kind}`}>+ Nova abordagem</a></div></section>
    <section className="approaches-toolbar"><form className="approaches-search" onSubmit={submitSearch}><Search size={17} /><input value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} placeholder={kind === "pessoas" ? "Nome, CPF, RG ou local" : "Placa, modelo, condutor ou local"} /><button type="submit">Buscar</button></form><button className={`approaches-filter-trigger${filterOpen ? " is-active" : ""}`} type="button" onClick={() => setFilterOpen((current) => !current)}><ClipboardCheck size={16} /> Filtros</button></section>
    {filterOpen ? <section className="approaches-filter-panel"><label>Status<select value={filters.status} onChange={(event) => changeFilter({ status: event.target.value })}><option value="">Todos</option><option value="ativa">Em atendimento</option><option value="encerrada">Encerrada</option><option value="finalizada">Finalizada</option><option value="cancelada">Cancelada</option></select></label><label>Regularização<select value={filters.regularizacao} onChange={(event) => changeFilter({ regularizacao: event.target.value })}><option value="">Todas</option><option value="pendente">Pendente</option><option value="regularizado">Regularizada</option><option value="concluido">Concluída</option></select></label><label>De<input type="date" value={filters.de} onChange={(event) => changeFilter({ de: event.target.value })} /></label><label>Até<input type="date" value={filters.ate} onChange={(event) => changeFilter({ ate: event.target.value })} /></label><label className="approach-check"><input type="checkbox" checked={filters.somenteAtivas} onChange={(event) => changeFilter({ somenteAtivas: event.target.checked })} /> Apenas registros ativos</label><button className="approach-clear" type="button" onClick={() => { setFilters(APPROACH_FILTERS_EMPTY); setSearchDraft(""); }}>Limpar filtros</button></section> : null}
    <div className="approach-tabs" role="tablist"><button className={kind === "pessoas" ? "is-active" : ""} type="button" role="tab" aria-selected={kind === "pessoas"} onClick={() => setKind("pessoas")}><UserRound size={17} /> Pessoas <b>{peopleCount || (kind === "pessoas" ? total : 0)}</b></button><button className={kind === "veiculos" ? "is-active" : ""} type="button" role="tab" aria-selected={kind === "veiculos"} onClick={() => setKind("veiculos")}><CarFront size={17} /> Veículos <b>{vehicleCount || (kind === "veiculos" ? total : 0)}</b></button></div>
    {error ? <section className="approaches-state is-error"><p>{error}</p><button type="button" onClick={() => void load(page)}>Tentar novamente</button></section> : loading && !items.length ? <section className="approaches-state"><RefreshCw className="spin" size={22} /><p>Carregando registros protegidos…</p></section> : visibleItems.length ? <><ul className="approach-list">{visibleItems.map((item) => <Card key={`${item.kind}-${item.id}`} item={item} onOpen={() => setDetail(item)} />)}</ul>{page === 0 && total > PAGE_SIZE ? <button className="approach-more" type="button" onClick={() => void load(page + 1, true)} disabled={loading}>{loading ? "Carregando…" : "Carregar mais registros"}</button> : null}</> : <section className="approaches-state"><span className="approaches-state-icon">{kind === "pessoas" ? <UserRound size={21} /> : <CarFront size={21} />}</span><h2>Nenhum registro encontrado</h2><p>Ajuste a busca ou os filtros para consultar outra abordagem.</p></section>}
    {detail ? <Detail item={detail} profile={profile} onChanged={() => void load()} onClose={() => { setDetail(null); if (window.location.hash.includes("id=")) window.location.hash = "#/abordagens"; }} /> : null}
  </main>;
}
