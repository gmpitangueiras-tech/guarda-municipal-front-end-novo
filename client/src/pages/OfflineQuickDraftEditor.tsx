import { useEffect, useState } from "react";
import { ArrowLeft, CircleAlert, LockKeyhole, Save, ShieldCheck } from "lucide-react";
import OccurrenceAttachments, { type AnexoRascunho } from "@/components/occurrences/OccurrenceAttachments";
import { classificarAnexo } from "@/lib/attachmentPolicy";
import { offlineDraftsData, type QuickDraftFormState, type QuickDraftRecord } from "@/lib/offlineDraftsData";
import { FORMAS_SOLICITACAO, GRAVIDADES, TIPOS_REGISTRO, TOM_GRAVIDADE } from "@/lib/ocorrencias";
import { OfflineVaultError } from "@/lib/offlineVault";

type Props = {
  ownerProfileId: string;
  record: QuickDraftRecord;
  onBack: () => void;
  onSaved: () => void;
};

function initialAttachments(record: QuickDraftRecord): AnexoRascunho[] {
  return record.files.flatMap((stored) => {
    const file = new File([stored.blob], stored.name, { type: stored.type });
    const tipo = classificarAnexo(file);
    return tipo ? [{ id: stored.id, file, tipo }] : [];
  });
}

function safeError(error: unknown): string {
  if (error instanceof OfflineVaultError && error.code === "quota_exceeded") {
    return "Não há espaço local suficiente. A versão anterior do rascunho permanece preservada.";
  }
  if (error instanceof OfflineVaultError && error.code === "already_queued") {
    return "Este rascunho está na fila local e não pode mais ser editado.";
  }
  return "Não foi possível salvar neste aparelho. A versão anterior permanece preservada.";
}

export default function OfflineQuickDraftEditor({ ownerProfileId, record, onBack, onSaved }: Props) {
  const [form, setForm] = useState<QuickDraftFormState>(() => ({ ...record.payload.form }));
  const [attachments, setAttachments] = useState<AnexoRascunho[]>(() => initialAttachments(record));
  const [saveState, setSaveState] = useState<"saving" | "saved" | "error">("saved");
  const [error, setError] = useState<string | null>(null);

  async function saveSnapshot() {
    setSaveState("saving");
    setError(null);
    try {
      await offlineDraftsData.saveQuickDraft({
        ownerProfileId,
        id: record.summary.id,
        form: { ...form },
        step: record.payload.step,
        files: attachments.map(({ id, file }) => ({ id, name: file.name, type: file.type, blob: file })),
      });
      setSaveState("saved");
      onSaved();
    } catch (caught) {
      setSaveState("error");
      setError(safeError(caught));
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void saveSnapshot(), 650);
    return () => window.clearTimeout(timer);
  }, [form, attachments]);

  function change<K extends keyof QuickDraftFormState>(field: K, value: QuickDraftFormState[K]) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  return (
    <section className="offline-vault-card offline-quick-draft-editor" aria-labelledby="offline-quick-draft-title">
      <div className="offline-vault-section-heading">
        <div>
          <p className="offline-vault-eyebrow">Somente neste dispositivo · BO Rápido</p>
          <h2 id="offline-quick-draft-title">Retomar rascunho</h2>
        </div>
        <button className="offline-vault-secondary" type="button" onClick={onBack}>
          <ArrowLeft size={15} aria-hidden="true" /> Voltar à lista
        </button>
      </div>

      <p className="offline-vault-local-only" role="note">
        <ShieldCheck size={16} aria-hidden="true" />
        <span>Editor local isolado. Nenhuma consulta ou escrita no servidor é feita por esta tela.</span>
      </p>

      <p className="offline-vault-note">Etapa registrada quando foi salvo: {record.payload.step + 1} de 7. Retomar aqui não cria nem altera ocorrência no servidor.</p>

      <div className="occurrence-new-grid">
        <label className="occurrence-new-field">
          <span>Forma de solicitação</span>
          <select value={form.forma_solicitacao} onChange={(event) => change("forma_solicitacao", event.target.value)}>
            <option value="">Selecione…</option>
            {FORMAS_SOLICITACAO.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="occurrence-new-field">
          <span>Tipo de ocorrência</span>
          <select value={form.tipo_ocorrencia} onChange={(event) => change("tipo_ocorrencia", event.target.value)}>
            <option value="">Selecione o tipo…</option>
            {TIPOS_REGISTRO.map((tipo) => <option key={tipo.valor} value={tipo.valor}>{tipo.rotulo}</option>)}
          </select>
        </label>
        <label className="occurrence-new-field">
          <span>Local da ocorrência</span>
          <input value={form.local} autoComplete="off" onChange={(event) => change("local", event.target.value)} />
        </label>
        <label className="occurrence-new-field">
          <span>Data e hora do fato</span>
          <input type="datetime-local" value={form.inicio} onChange={(event) => change("inicio", event.target.value)} />
        </label>
        <label className="occurrence-new-field">
          <span>Data e hora do encerramento</span>
          <input type="datetime-local" value={form.fim} onChange={(event) => change("fim", event.target.value)} />
        </label>
        <label className="occurrence-new-field">
          <span>Bairro</span>
          <input value={form.bairro} autoComplete="off" onChange={(event) => change("bairro", event.target.value)} />
        </label>
        <label className="occurrence-new-field">
          <span>Ponto de referência</span>
          <input value={form.referencia} autoComplete="off" onChange={(event) => change("referencia", event.target.value)} />
        </label>
        <label className="occurrence-new-field">
          <span>Rodovia</span>
          <input value={form.rodovia} autoComplete="off" onChange={(event) => change("rodovia", event.target.value)} />
        </label>
        <label className="occurrence-new-field">
          <span>Coordenadas</span>
          <input value={form.coordenadas} autoComplete="off" onChange={(event) => change("coordenadas", event.target.value)} />
        </label>
        <label className="occurrence-new-field">
          <span>Código operacional</span>
          <input value={form.codigoOperacional} autoComplete="off" onChange={(event) => change("codigoOperacional", event.target.value)} />
        </label>
        <label className="occurrence-new-field">
          <span>Número de BO externo</span>
          <input value={form.numeroBo} autoComplete="off" onChange={(event) => change("numeroBo", event.target.value)} />
        </label>
      </div>

      <div className="occurrence-severity-choice" role="group" aria-label="Gravidade">
        <span className="occurrence-choice-label">Gravidade</span>
        <div className="occurrence-severity-grid">
          {GRAVIDADES.map((option) => (
            <button
              key={option.valor}
              type="button"
              className={`occurrence-severity-button is-${TOM_GRAVIDADE[option.valor]}${form.gravidade === option.valor ? " is-active" : ""}`}
              aria-pressed={form.gravidade === option.valor}
              onClick={() => change("gravidade", option.valor)}
            >
              <strong>{option.rotulo}</strong>
            </button>
          ))}
        </div>
      </div>

      <details className="occurrence-optional-details">
        <summary>Solicitante <small>Opcional</small></summary>
        <div className="occurrence-new-grid">
          <label className="occurrence-new-field">
            <span>Nome do solicitante</span>
            <input value={form.nome} autoComplete="off" onChange={(event) => change("nome", event.target.value)} />
          </label>
          <label className="occurrence-new-field">
            <span>Telefone</span>
            <input value={form.telefone} autoComplete="off" onChange={(event) => change("telefone", event.target.value)} />
          </label>
          <label className="occurrence-new-field">
            <span>CPF</span>
            <input value={form.cpf} autoComplete="off" onChange={(event) => change("cpf", event.target.value)} />
          </label>
          <label className="occurrence-new-field">
            <span>RG</span>
            <input value={form.rg} autoComplete="off" onChange={(event) => change("rg", event.target.value)} />
          </label>
          <label className="occurrence-new-field">
            <span>Endereço do solicitante</span>
            <input value={form.enderecoSolicitante} autoComplete="off" onChange={(event) => change("enderecoSolicitante", event.target.value)} />
          </label>
          <label className="occurrence-new-field">
            <span>Bairro do solicitante</span>
            <input value={form.bairroSolicitante} autoComplete="off" onChange={(event) => change("bairroSolicitante", event.target.value)} />
          </label>
          <label className="occurrence-new-field">
            <span>Código municipal</span>
            <input value={form.codigoMunicipal} autoComplete="off" onChange={(event) => change("codigoMunicipal", event.target.value)} />
          </label>
          <label className="occurrence-new-field">
            <span>Complemento</span>
            <input value={form.complemento} autoComplete="off" onChange={(event) => change("complemento", event.target.value)} />
          </label>
          <label className="occurrence-new-field">
            <span>Identificação adicional</span>
            <input value={form.identificacaoAdicional} autoComplete="off" onChange={(event) => change("identificacaoAdicional", event.target.value)} />
          </label>
        </div>
      </details>

      <label className="occurrence-new-field">
        <span>Relato objetivo</span>
        <textarea rows={5} value={form.relato} onChange={(event) => change("relato", event.target.value)} />
      </label>

      <div className="offline-vault-team-lock" role="note">
        <LockKeyhole size={15} aria-hidden="true" />
        <span>A equipe vinculada (responsável e apoio) foi preservada. Validar novamente a equipe exige o fluxo autenticado.</span>
      </div>

      <OccurrenceAttachments
        modo="rapido"
        anexos={attachments}
        onAdicionar={(files) => setAttachments((current) => [...current, ...files])}
        onRemover={(id) => setAttachments((current) => current.filter((item) => item.id !== id))}
      />

      <div className="offline-vault-editor-footer">
        <p className={`offline-vault-save-state is-${saveState}`} role={saveState === "error" ? "alert" : "status"}>
          {saveState === "saving" ? "Salvando…" : saveState === "saved" ? "Salvo neste aparelho." : "A última alteração não foi salva."}
        </p>
        <button className="offline-vault-primary" type="button" onClick={() => void saveSnapshot()}>
          <Save size={15} aria-hidden="true" /> Salvar agora
        </button>
      </div>
      {error ? <p className="offline-vault-feedback is-error" role="alert"><CircleAlert size={15} aria-hidden="true" /> {error}</p> : null}
      <p className="offline-vault-note">Esta edição permanece somente no cofre. A fila local não é sincronizada automaticamente; a validação e o preparo para registro no servidor devem ocorrer no fluxo autenticado.</p>
    </section>
  );
}
