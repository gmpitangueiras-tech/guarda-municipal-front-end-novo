import { CalendarDays, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { MURAL_CATEGORIES, type MuralCategory, type MuralNoticeFilters } from "@/lib/mural";

type MuralFiltersProps = {
  value: MuralNoticeFilters;
  onChange: (next: MuralNoticeFilters) => void;
  onApply: (filters?: MuralNoticeFilters) => void;
  onReset: () => void;
  busy?: boolean;
};

const LABELS: Record<MuralCategory | "todos", string> = {
  todos: "Todos",
  noticia: "Notícia",
  alerta: "Alerta",
  ordem_servico: "Ordem de serviço",
  informativo: "Informativo",
  procurado: "Procurado",
  desaparecido: "Desaparecido",
};
const CATEGORIES: Array<MuralCategory | "todos"> = ["todos", ...MURAL_CATEGORIES];

export default function MuralFilters({ value, onChange, onApply, onReset, busy = false }: MuralFiltersProps) {
  return (
    <section className="mural-filters-panel" aria-label="Busca e filtros do Mural">
      <form className="mural-filters-form" onSubmit={(event) => { event.preventDefault(); onApply(); }}>
        <div className="mural-filter-search">
          <Search size={17} aria-hidden="true" />
          <label className="sr-only" htmlFor="mural-filter-search-input">Buscar por título ou conteúdo</label>
          <input
            id="mural-filter-search-input"
            type="search"
            value={value.busca ?? ""}
            onChange={(event) => onChange({ ...value, busca: event.target.value })}
            placeholder="Buscar por título ou conteúdo"
            maxLength={120}
          />
          <button type="submit" disabled={busy} aria-label="Aplicar busca">Buscar</button>
        </div>
        <div className="mural-filter-dates">
          <label><span><CalendarDays size={14} aria-hidden="true" /> De</span><input type="date" value={value.de ?? ""} onChange={(event) => onChange({ ...value, de: event.target.value })} /></label>
          <label><span><CalendarDays size={14} aria-hidden="true" /> Até</span><input type="date" value={value.ate ?? ""} onChange={(event) => onChange({ ...value, ate: event.target.value })} /></label>
          <button className="mural-filter-apply" type="button" onClick={() => onApply()} disabled={busy}><SlidersHorizontal size={15} aria-hidden="true" /> Filtrar período</button>
          <button className="mural-filter-reset" type="button" onClick={onReset} disabled={busy}><RotateCcw size={14} aria-hidden="true" /><span>Limpar</span></button>
        </div>
      </form>
      <div className="mural-filter-categories" role="group" aria-label="Filtrar por categoria">
        {CATEGORIES.map((category) => {
          const active = (value.categoria ?? "todos") === category;
          return <button
            key={category}
            type="button"
            className={`mural-filter-category${active ? " is-active" : ""}`}
            aria-pressed={active}
            disabled={busy}
            onClick={() => {
              const next = { ...value, categoria: category };
              onChange(next);
              onApply(next);
            }}
          >{LABELS[category]}</button>;
        })}
      </div>
    </section>
  );
}
