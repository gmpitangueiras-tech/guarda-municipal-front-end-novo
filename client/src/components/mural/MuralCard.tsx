import { useState } from "react";
import { CalendarDays, CircleCheck, CircleHelp, Eye, MapPin, MessageCircle, Pencil, ShieldAlert, ThumbsUp, Trash2 } from "lucide-react";
import type { MuralNotice, MuralReactionType } from "@/lib/mural";
import MuralComments from "@/components/mural/MuralComments";
import MuralMediaGallery from "@/components/mural/MuralMediaGallery";

type MuralCardProps = {
  notice: MuralNotice;
  canManage: boolean;
  reactionBusy?: boolean;
  deleteBusy?: boolean;
  onReaction: (noticeId: string, type: MuralReactionType) => void;
  onEdit: (notice: MuralNotice) => void;
  onDelete: (notice: MuralNotice) => void;
};

const CATEGORY_LABEL: Record<MuralNotice["tipo"], string> = {
  noticia: "Notícia",
  alerta: "Alerta",
  ordem_servico: "Ordem de serviço",
  informativo: "Informativo",
  procurado: "Procurado",
  desaparecido: "Desaparecido",
};
const REACTIONS: Array<{ type: MuralReactionType; label: string; Icon: typeof ThumbsUp }> = [
  { type: "like", label: "Curtir", Icon: ThumbsUp },
  { type: "olhos", label: "Ciente", Icon: Eye },
  { type: "alerta", label: "Alerta", Icon: ShieldAlert },
  { type: "ok", label: "Confirmar", Icon: CircleCheck },
  { type: "duvida", label: "Dúvida", Icon: CircleHelp },
];

function formatDate(value: string | null): string {
  if (!value) return "Data não informada";
  const parsed = new Date(value.includes("T") ? value : value.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return "Data não informada";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(parsed);
}

function displayAuthor(notice: MuralNotice): string {
  return notice.autor?.apelido?.trim() || notice.autor?.nome_completo?.trim() || "Guarda Municipal";
}

export default function MuralCard({ notice, canManage, reactionBusy = false, deleteBusy = false, onReaction, onEdit, onDelete }: MuralCardProps) {
  const [showComments, setShowComments] = useState(false);
  return (
    <article className={`mural-card${notice.prioridade ? " is-priority" : ""}`} aria-labelledby={`mural-title-${notice.id}`}>
      <header className="mural-card-header">
        <div className="mural-card-author-mark" aria-hidden="true">{displayAuthor(notice).slice(0, 1).toLocaleUpperCase("pt-BR")}</div>
        <div className="mural-card-author"><strong>{displayAuthor(notice)}</strong><span>{notice.autor?.perfil || "Equipe GM"} · {formatDate(notice.criado_em)}</span></div>
        <div className="mural-card-labels"><span className={`mural-card-category is-${notice.tipo}`}>{CATEGORY_LABEL[notice.tipo]}</span>{notice.prioridade ? <span className="mural-card-priority">Prioritário</span> : null}</div>
      </header>
      <div className="mural-card-content">
        <h2 id={`mural-title-${notice.id}`}>{notice.titulo}</h2>
        <p>{notice.conteudo}</p>
      </div>
      {(notice.localizacao || notice.tag) ? <div className="mural-card-meta">{notice.localizacao ? <span><MapPin size={13} aria-hidden="true" />{notice.localizacao}</span> : null}{notice.tag ? <span className="mural-card-tag">{notice.tag}</span> : null}{notice.atualizado_em && notice.atualizado_em !== notice.criado_em ? <span><CalendarDays size={13} aria-hidden="true" /> Atualizado {formatDate(notice.atualizado_em)}</span> : null}</div> : null}
      {notice.anexos.length ? <MuralMediaGallery attachments={notice.anexos} title={`Imagens do aviso: ${notice.titulo}`} /> : null}
      <footer className="mural-card-actions">
        <div className="mural-reactions" role="group" aria-label="Reações ao aviso">
          {REACTIONS.map(({ type, label, Icon }) => {
            const selected = notice.minhaReacao === type;
            const count = notice.reacoes[type] ?? 0;
            return <button key={type} type="button" className={`mural-reaction${selected ? " is-selected" : ""}`} onClick={() => onReaction(notice.id, type)} disabled={reactionBusy} aria-pressed={selected} aria-label={`${label}: ${count}${selected ? ", selecionada. Selecione novamente para remover." : ""}`} title={label}>
              <Icon size={15} aria-hidden="true" /><span>{count}</span>
            </button>;
          })}
        </div>
        <div className="mural-card-secondary-actions">
          <button type="button" className={`mural-comments-toggle${showComments ? " is-active" : ""}`} onClick={() => setShowComments((value) => !value)} aria-expanded={showComments} aria-controls={`mural-comments-${notice.id}`}><MessageCircle size={15} aria-hidden="true" /> {showComments ? "Ocultar comentários" : "Comentários"}</button>
          {canManage ? <button type="button" className="mural-edit-button" onClick={() => onEdit(notice)}><Pencil size={14} aria-hidden="true" /> Editar</button> : null}
          {canManage ? <button type="button" className="mural-delete-button" onClick={() => onDelete(notice)} disabled={deleteBusy}>{deleteBusy ? "Excluindo…" : <><Trash2 size={14} aria-hidden="true" /> Excluir</>}</button> : null}
        </div>
      </footer>
      {showComments ? <div id={`mural-comments-${notice.id}`}><MuralComments key={notice.id} noticeId={notice.id} initialPreview={notice.comentariosPreview} /></div> : null}
    </article>
  );
}
