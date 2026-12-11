import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Activity, ArrowLeft, BarChart3, CarFront, CheckCircle2, Clock3, Download, Info, LockKeyhole, RefreshCw, ShieldCheck, Users } from "lucide-react";
import {
  carregarRelatorios,
  ErroValidacaoFiltroRelatorios,
  OPCOES_TIPO_OCORRENCIA_RELATORIO,
  periodoRelatoriosPadrao,
  validarFiltroRelatorios,
  type ContagemPorCodigo,
  type FiltroRelatorios,
  type ResultadoRelatorios,
  type SerieMensal,
  type TipoOcorrenciaRelatorio,
} from "@/lib/reports";
import type { PerfilFuncional } from "@/lib/auth";
import { CATALOGO_RELATORIOS, GRUPOS_RELATORIOS, obterRelatorioCatalogo, resumoRelatorio } from "@/lib/reportsCatalog";
import { exportarRelatorioPdf } from "@/lib/reportsPdf";
import "./Reports.css";

const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percentual = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 1 });

const ROTULOS: Record<string, string> = {
  draft: "Rascunho",
  pending_sync: "Aguardando sincronização",
  synced: "Sincronizada",
  cancelled: "Cancelada",
  pending_rectification: "Retificação pendente",
  rectified: "Retificada",
  rectification_rejected: "Retificação rejeitada",
  nao_classificado: "Não classificado",
  em_atendimento: "Em atendimento",
  encerrada: "Encerrada",
  encerrada_sem_horario: "Encerrada sem horário",
  cancelada: "Cancelada",
  inconsistente: "Inconsistente",
  em_redacao: "Em redação",
  incompleto: "Incompleto",
  concluido: "Concluído",
  retificando: "Em retificação",
  retificado: "Retificado",
  falha_sincronia: "Falha de sincronização",
  reconhecido: "Sincronização reconhecida",
  aguardando_reconhecimento: "Aguardando reconhecimento",
  ativa: "Ativa",
  encerrada_abordagem: "Encerrada",
  finalizada: "Finalizada",
  cancelada_abordagem: "Cancelada",
  abordagem: "Abordagem",
  averiguacao: "Averiguação",
  encaminhamento: "Encaminhamento",
  finalizacao: "Finalização",
};

function rotuloCodigo(codigo: string) {
  if (codigo === "encerrada" || codigo === "cancelada") return ROTULOS[codigo];
  return ROTULOS[codigo] ?? codigo.replaceAll("_", " ");
}

function formatarDataCivil(valor: string) {
  const data = new Date(`${valor}T12:00:00.000Z`);
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "short", year: "numeric" }).format(data);
}

function formatarMes(valor: string) {
  const [ano, mes] = valor.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "short", year: "numeric" })
    .format(new Date(Date.UTC(ano, mes - 1, 1)));
}

function formatarGeracao(valor: string) {
  const instante = new Date(valor);
  if (!Number.isFinite(instante.getTime())) return "Horário indisponível";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  }).format(instante);
}

function erroVisivel(erro: unknown) {
  return erro instanceof Error ? erro.message : "Não foi possível carregar os relatórios. Tente novamente.";
}

function MetricCard({ label, value, detail, tone = "blue", icon }: {
  label: string;
  value: string;
  detail: string;
  tone?: "forest" | "gold" | "blue" | "plum";
  icon: ReactNode;
}) {
  return (
    <article className={`reports-metric-card is-${tone}`}>
      <div className="reports-metric-head">
        <span className="reports-metric-icon" aria-hidden="true">{icon}</span>
        <span className="reports-metric-label">{label}</span>
      </div>
      <strong className="reports-metric-value">{value}</strong>
      <span className="reports-metric-detail">{detail}</span>
    </article>
  );
}

function BarList({ items, label, emptyText = "Sem registros no período" }: {
  items: readonly { label: string; value: number }[];
  label: string;
  emptyText?: string;
}) {
  const maximum = Math.max(0, ...items.map((item) => item.value));
  if (items.length === 0) return <p className="reports-chart-empty">{emptyText}</p>;

  return (
    <ol className="reports-bar-list" aria-label={label}>
      {items.map((item) => {
        const width = maximum > 0 ? Math.max(item.value > 0 ? 3 : 0, (item.value / maximum) * 100) : 0;
        return (
          <li className="reports-bar-row" key={item.label}>
            <span className="reports-bar-label">{item.label}</span>
            <span className="reports-bar-track" aria-hidden="true"><span className="reports-bar-fill" style={{ width: `${width}%` }} /></span>
            <strong className="reports-bar-value">{numero.format(item.value)}</strong>
          </li>
        );
      })}
    </ol>
  );
}

function MonthlyBars({ items, label, emptyText }: { items: readonly SerieMensal[]; label: string; emptyText: string }) {
  return <BarList items={items.map((item) => ({ label: formatarMes(item.mes), value: item.total }))} label={label} emptyText={emptyText} />;
}

function Distribution({ title, description, items }: {
  title: string;
  description: string;
  items: readonly ContagemPorCodigo[];
}) {
  return (
    <section className="reports-panel reports-distribution" aria-label={title}>
      <div className="reports-panel-heading">
        <div><p className="reports-eyebrow">DISTRIBUIÇÃO</p><h3>{title}</h3><p>{description}</p></div>
      </div>
      <BarList items={items.map((item) => ({ label: rotuloCodigo(item.codigo), value: item.total }))} label={`Contagens: ${title}`} />
    </section>
  );
}

function formatarOpcional(numeroMinutos: number | null) {
  return numeroMinutos === null ? "Sem dados suficientes" : `${decimal.format(numeroMinutos)} min`;
}

function SectionHeading({ id, eyebrow, title, description, children }: {
  id?: string;
  eyebrow: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="reports-section-heading">
      <div><p className="reports-eyebrow">{eyebrow}</p><h2 id={id}>{title}</h2><p>{description}</p></div>
      {children}
    </div>
  );
}

export default function Reports({ profile }: { profile: PerfilFuncional }) {
  const baseInicial = periodoRelatoriosPadrao();
  const [dataInicio, setDataInicio] = useState(baseInicial.dataInicio);
  const [dataFim, setDataFim] = useState(baseInicial.dataFim);
  const [tipoOcorrencia, setTipoOcorrencia] = useState<TipoOcorrenciaRelatorio | "">("");
  const [resultado, setResultado] = useState<ResultadoRelatorios | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [erroFiltro, setErroFiltro] = useState<string | null>(null);
  const [relatorioAtivo, setRelatorioAtivo] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);
  const [mensagemExportacao, setMensagemExportacao] = useState<string | null>(null);
  const requisicaoAtual = useRef(0);

  const consultar = useCallback(async (filtro: FiltroRelatorios) => {
    const idRequisicao = ++requisicaoAtual.current;
    setCarregando(true);
    setErro(null);
    setErroFiltro(null);
    setResultado(null);
    try {
      const dados = await carregarRelatorios(filtro);
      if (requisicaoAtual.current === idRequisicao) setResultado(dados);
    } catch (falha) {
      if (requisicaoAtual.current === idRequisicao) setErro(erroVisivel(falha));
    } finally {
      if (requisicaoAtual.current === idRequisicao) setCarregando(false);
    }
  }, []);

  useEffect(() => {
    const padrao = periodoRelatoriosPadrao();
    setDataInicio(padrao.dataInicio);
    setDataFim(padrao.dataFim);
    setTipoOcorrencia("");
    void consultar({ ...padrao, tipoOcorrencia: null });
    return () => { requisicaoAtual.current += 1; };
  }, [profile.id, consultar]);

  function aplicarFiltros() {
    const filtro: FiltroRelatorios = {
      dataInicio,
      dataFim,
      tipoOcorrencia: tipoOcorrencia || null,
    };
    try {
      validarFiltroRelatorios(filtro);
      void consultar(filtro);
    } catch (falha) {
      requisicaoAtual.current += 1;
      setCarregando(false);
      setResultado(null);
      setErro(null);
      setErroFiltro(falha instanceof ErroValidacaoFiltroRelatorios ? falha.message : erroVisivel(falha));
    }
  }

  function abrirRelatorio(id: string) {
    setMensagemExportacao(null);
    setRelatorioAtivo(id);
    window.setTimeout(() => document.getElementById("reports-detail")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  }

  async function exportarAtivo() {
    if (!resultado || !relatorioAtivo || !obterRelatorioCatalogo(relatorioAtivo)?.suportado) return;
    setExportando(true);
    setMensagemExportacao(null);
    try {
      const metadados = await exportarRelatorioPdf(relatorioAtivo, resultado);
      setMensagemExportacao(`PDF oficial gerado: ${metadados.nomeArquivo} · hash ${metadados.hash.slice(0, 16)}…`);
    } catch (falha) {
      setMensagemExportacao(falha instanceof Error ? falha.message : "Não foi possível gerar o PDF oficial.");
    } finally {
      setExportando(false);
    }
  }

  const filtrosPendentes = resultado !== null && (
    resultado.periodo.data_inicio !== dataInicio ||
    resultado.periodo.data_fim !== dataFim ||
    (resultado.periodo.tipo_ocorrencia ?? "") !== tipoOcorrencia
  );

  return (
    <main className="reports-content">
      <header className="reports-hero">
        <div className="reports-hero-copy">
          <p className="reports-eyebrow">INTELIGÊNCIA OPERACIONAL · DADOS AGREGADOS</p>
          <h1>Relatórios <span>gerenciais</span></h1>
          <p>Visão resumida dos registros no período, com filtros explícitos e indicadores sem identificação individual.</p>
        </div>
        <div className="reports-hero-mark" aria-hidden="true"><BarChart3 size={30} /></div>
      </header>

      <section className="reports-catalog" aria-labelledby="reports-catalog-title">
        <div className="reports-catalog-heading">
          <div><p className="reports-eyebrow">CATÁLOGO OPERACIONAL</p><h2 id="reports-catalog-title">Relatórios disponíveis</h2><p>Selecione um relatório para consultar o recorte agregado e exportar a versão oficial em PDF.</p></div>
          <span className="reports-catalog-count">{CATALOGO_RELATORIOS.length} relatórios</span>
        </div>
        <div className="reports-catalog-groups">
          {GRUPOS_RELATORIOS.map((grupo) => {
            const itens = CATALOGO_RELATORIOS.filter((item) => item.grupo === grupo.id);
            return <section className="reports-catalog-group" key={grupo.id} aria-labelledby={`reports-group-${grupo.id}`}>
              <div className="reports-catalog-group-heading"><div><h3 id={`reports-group-${grupo.id}`}>{grupo.titulo}</h3><p>{grupo.descricao}</p></div><span>{itens.length}</span></div>
              <div className="reports-catalog-grid">
                {itens.map((item) => { const Icon = item.icon; return <button key={item.id} type="button" className={`reports-catalog-card is-${item.cor}${relatorioAtivo === item.id ? " is-active" : ""}`} onClick={() => abrirRelatorio(item.id)}>
                  <span className="reports-catalog-icon"><Icon size={17} aria-hidden="true" /></span>
                  <span className="reports-catalog-copy"><strong>{item.nome}</strong><span>{item.descricao}</span>{item.suportado ? <small><CheckCircle2 size={12} aria-hidden="true" /> Agregado autorizado</small> : <small className="is-unavailable"><LockKeyhole size={12} aria-hidden="true" /> Indisponível no contrato atual</small>}</span>
                  <span className="reports-catalog-arrow" aria-hidden="true">›</span>
                </button>; })}
              </div>
            </section>;
          })}
        </div>
      </section>

      <form className="reports-filter-panel" onSubmit={(event) => { event.preventDefault(); aplicarFiltros(); }} aria-label="Filtros dos relatórios">
        <div className="reports-filter-heading">
          <div><p className="reports-eyebrow">RECORTE DOS DADOS</p><h2>Escolha o período</h2></div>
          <span className="reports-filter-hint">Datas inclusivas · fuso de São Paulo</span>
        </div>
        <div className="reports-filter-grid">
          <label className="reports-field"><span>Data inicial</span><input type="date" min="1900-01-01" value={dataInicio} onChange={(event) => setDataInicio(event.target.value)} required /></label>
          <label className="reports-field"><span>Data final</span><input type="date" min="1900-01-01" value={dataFim} onChange={(event) => setDataFim(event.target.value)} required /></label>
          <label className="reports-field reports-type-field"><span>Tipo de ocorrência</span>
            <select value={tipoOcorrencia} onChange={(event) => setTipoOcorrencia(event.target.value as TipoOcorrenciaRelatorio | "")}>
              <option value="">Todos os tipos</option>
              {OPCOES_TIPO_OCORRENCIA_RELATORIO.map((opcao) => <option key={opcao.valor} value={opcao.valor}>{opcao.rotulo}</option>)}
            </select>
          </label>
          <button className="reports-refresh-button" type="submit" aria-busy={carregando}>
            <RefreshCw size={16} aria-hidden="true" className={carregando ? "is-spinning" : undefined} />
            {carregando ? "Atualizando…" : "Atualizar relatórios"}
          </button>
        </div>
        <p className="reports-filter-note"><Info size={14} aria-hidden="true" /> O tipo selecionado filtra indicadores de ocorrências; os totais e séries de abordagens permanecem independentes.</p>
        {erroFiltro && <p className="reports-feedback is-error" role="alert">{erroFiltro}</p>}
      </form>

      {filtrosPendentes && <p className="reports-pending-note" role="status">Filtros alterados. Os dados mostrados correspondem à consulta anterior; atualize para aplicar o novo recorte.</p>}

      {relatorioAtivo && <section className="reports-detail-card" id="reports-detail" aria-labelledby="reports-detail-title">
        {(() => { const item = obterRelatorioCatalogo(relatorioAtivo); if (!item) return null; const Icon = item.icon; const resumo = resultado ? resumoRelatorio(relatorioAtivo, resultado) : null; return <>
          <div className="reports-detail-top"><button type="button" className="reports-back-button" onClick={() => setRelatorioAtivo(null)}><ArrowLeft size={15} aria-hidden="true" /> Catálogo</button><span className={`reports-detail-status ${item.suportado ? "is-supported" : "is-unavailable"}`}>{item.suportado ? <><CheckCircle2 size={13} /> Contrato agregado</> : <><LockKeyhole size={13} /> Escopo restrito</>}</span></div>
          <div className="reports-detail-heading"><span className={`reports-detail-icon is-${item.cor}`}><Icon size={22} aria-hidden="true" /></span><div><p className="reports-eyebrow">{GRUPOS_RELATORIOS.find((grupo) => grupo.id === item.grupo)?.titulo}</p><h2 id="reports-detail-title">{item.nome}</h2><p>{item.descricao}</p></div></div>
          {!item.suportado ? <div className="reports-unavailable-box"><LockKeyhole size={18} aria-hidden="true" /><div><strong>Relatório indisponível neste contrato</strong><p>{item.motivoIndisponivel}</p><span>Nenhuma consulta individual adicional foi realizada.</span></div></div> : resultado && resumo ? <><div className="reports-detail-lines">{resumo.linhas.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div><p className="reports-detail-note"><ShieldCheck size={14} aria-hidden="true" /> {resumo.observacao}</p><div className="reports-detail-actions"><button type="button" className="reports-pdf-button" onClick={() => void exportarAtivo()} disabled={exportando}><Download size={15} aria-hidden="true" /> {exportando ? "Gerando PDF…" : "Exportar PDF oficial"}</button>{mensagemExportacao && <span className="reports-export-feedback" role="status">{mensagemExportacao}</span>}</div></> : <p className="reports-detail-waiting">Aplique os filtros e aguarde o agregado para consultar este relatório.</p>}
        </>; })()}
      </section>}

      {erro && (
        <section className="reports-feedback reports-load-error" role="alert">
          <div><strong>Relatórios indisponíveis</strong><span>{erro}</span></div>
          <button type="button" onClick={aplicarFiltros}><RefreshCw size={14} aria-hidden="true" /> Tentar novamente</button>
        </section>
      )}

      {carregando && !resultado ? (
        <section className="reports-loading" role="status" aria-live="polite"><span className="reports-spinner" aria-hidden="true" /><div><strong>Consultando os dados agregados</strong><span>Aguarde enquanto o período é processado.</span></div></section>
      ) : null}

      {resultado && !erro && (
        <>
          <div className="reports-result-meta" role="status">
            <span><ShieldCheck size={15} aria-hidden="true" /> Período consultado: <strong>{formatarDataCivil(resultado.periodo.data_inicio)} a {formatarDataCivil(resultado.periodo.data_fim)}</strong></span>
            <span>Atualizado em {formatarGeracao(resultado.gerado_em)} · {resultado.escopo === "corporacao" ? "Escopo operacional" : "Seus registros"}</span>
          </div>

          <section className="reports-section" aria-labelledby="reports-summary-title">
            <SectionHeading id="reports-summary-title" eyebrow="RESUMO DO PERÍODO" title="Indicadores principais" description="Contagens de registros cadastrados e métricas com denominadores identificados.">
              <span className="reports-total-days">{numero.format(resultado.periodo.dias)} {resultado.periodo.dias === 1 ? "dia" : "dias"}</span>
            </SectionHeading>
            <div className="reports-metric-grid">
              <MetricCard label="Ocorrências cadastradas" value={numero.format(resultado.ocorrencias.total_cadastradas)} detail="Registros criados no período" icon={<Activity size={17} />} />
              <MetricCard label="Média diária" value={`${decimal.format(resultado.ocorrencias.media_cadastros_por_dia)}`} detail="Cadastros por dia civil" tone="gold" icon={<BarChart3 size={17} />} />
              <MetricCard label="Abordagens de pessoas" value={numero.format(resultado.abordagens.pessoas.total)} detail="Registros ativos no período" tone="blue" icon={<Users size={17} />} />
              <MetricCard label="Abordagens de veículos" value={numero.format(resultado.abordagens.veiculos.total)} detail="Registros ativos no período" tone="plum" icon={<CarFront size={17} />} />
              <MetricCard label="Sincronização reconhecida" value={resultado.ocorrencias.taxa_sincronizacao_pct === null ? "—" : `${percentual.format(resultado.ocorrencias.taxa_sincronizacao_pct)}%`} detail={resultado.ocorrencias.total_cadastradas === 0 ? "Sem dados suficientes" : `${numero.format(resultado.ocorrencias.sincronizacao_concluida)} de ${numero.format(resultado.ocorrencias.total_cadastradas)} ocorrências`} tone="forest" icon={<ShieldCheck size={17} />} />
            </div>
          </section>

          {resultado.ocorrencias.total_cadastradas === 0 && (
            <p className="reports-empty-banner" role="status">Nenhuma ocorrência cadastrada neste período. Os indicadores de contagem estão zerados; taxas e durações sem amostra são exibidas como indisponíveis.</p>
          )}

          <section className="reports-section" aria-labelledby="reports-trends-title">
            <SectionHeading id="reports-trends-title" eyebrow="SÉRIES MENSAIS" title="Evolução no período" description="Totais por mês de cadastro. As séries exibem zero nos meses sem registros, sem projeção de tendência." />
            <div className="reports-panel-grid reports-trend-grid">
              <section className="reports-panel" aria-label="Evolução mensal de ocorrências">
                <div className="reports-panel-heading"><div><p className="reports-eyebrow">CADASTROS</p><h3>Ocorrências por mês</h3><p>Base: data de criação do registro</p></div></div>
                <MonthlyBars items={resultado.ocorrencias.evolucao_mensal} label="Ocorrências cadastradas por mês" emptyText="Nenhuma ocorrência cadastrada no período." />
              </section>
              <section className="reports-panel" aria-label="Evolução mensal de abordagens">
                <div className="reports-panel-heading"><div><p className="reports-eyebrow">CADASTROS</p><h3>Abordagens por mês</h3><p>Pessoas e veículos apresentados separadamente</p></div></div>
                <div className="reports-approach-trends">
                  <div><h4><Users size={14} aria-hidden="true" /> Pessoas</h4><MonthlyBars items={resultado.abordagens.pessoas.evolucao_mensal} label="Abordagens de pessoas cadastradas por mês" emptyText="Nenhuma abordagem de pessoa no período." /></div>
                  <div><h4><CarFront size={14} aria-hidden="true" /> Veículos</h4><MonthlyBars items={resultado.abordagens.veiculos.evolucao_mensal} label="Abordagens de veículos cadastradas por mês" emptyText="Nenhuma abordagem de veículo no período." /></div>
                </div>
              </section>
            </div>
          </section>

          <section className="reports-section" aria-labelledby="reports-breakdown-title">
            <SectionHeading id="reports-breakdown-title" eyebrow="PERFIL DAS OCORRÊNCIAS" title="Distribuições" description="Categorias controladas e agrupadas pelo servidor; não há detalhes de registros individuais." />
            <div className="reports-panel-grid">
              <section className="reports-panel" aria-label="Ocorrências por tipo">
                <div className="reports-panel-heading"><div><p className="reports-eyebrow">CATEGORIAS</p><h3>Por tipo de ocorrência</h3><p>Grupos pequenos são agregados em “Outras categorias”.</p></div></div>
                <ol className="reports-bar-list" aria-label="Contagem por tipo de ocorrência">
                  {resultado.ocorrencias.por_tipo.length === 0 ? <li className="reports-chart-empty">Sem registros no período</li> : resultado.ocorrencias.por_tipo.map((item) => (
                    <li className="reports-bar-row" key={item.categoria}>
                      <span className="reports-bar-label">{item.rotulo}</span>
                      <span className="reports-bar-track" aria-hidden="true"><span className="reports-bar-fill" style={{ width: `${item.total > 0 ? Math.max(3, item.total / Math.max(1, resultado.ocorrencias.total_cadastradas) * 100) : 0}%` }} /></span>
                      <strong className="reports-bar-value">{numero.format(item.total)}{item.percentual === null ? " · —" : ` · ${percentual.format(item.percentual)}%`}</strong>
                    </li>
                  ))}
                </ol>
              </section>
              <Distribution title="Estado atual" description="Estado observado no momento da geração." items={resultado.ocorrencias.status_atual} />
              <Distribution title="Situação do atendimento" description="Dimensão operacional separada do estado técnico." items={resultado.ocorrencias.situacao} />
              <Distribution title="Estado do documento" description="Situação documental informada pelo servidor." items={resultado.ocorrencias.documento} />
              <Distribution title="Sincronização" description="Reconhecimento técnico; não representa encerramento do atendimento." items={resultado.ocorrencias.sincronia} />
              <section className="reports-panel reports-location-note">
                <div className="reports-location-symbol"><Info size={18} aria-hidden="true" /></div>
                <div><p className="reports-eyebrow">LOCALIDADE</p><h3>Dimensão não disponível</h3><p>{resultado.ocorrencias.localidade.motivo}</p><span>{numero.format(resultado.ocorrencias.localidade.com_bairro)} com bairro · {numero.format(resultado.ocorrencias.localidade.sem_bairro)} sem bairro</span></div>
              </section>
            </div>
          </section>

          <section className="reports-section" aria-labelledby="reports-events-title">
            <SectionHeading id="reports-events-title" eyebrow="EVENTOS E TEMPOS" title="Atendimento, cancelamentos e retificações" description="Eventos são agrupados pela data específica do evento — não pela data de criação." />
            <div className="reports-panel-grid reports-event-grid">
              <section className="reports-panel reports-duration-panel">
                <div className="reports-panel-heading"><div><p className="reports-eyebrow">DURAÇÃO DO ATENDIMENTO</p><h3>Tempos registrados</h3><p>Atendimentos iniciados no período; encerramento com fallback de finalização.</p></div><Clock3 size={19} aria-hidden="true" /></div>
                <div className="reports-duration-values">
                  <div><span>Média</span><strong>{formatarOpcional(resultado.duracao_atendimento.media_min)}</strong></div>
                  <div><span>Mediana</span><strong>{formatarOpcional(resultado.duracao_atendimento.mediana_min)}</strong></div>
                </div>
                <div className="reports-duration-foot"><span>Amostra válida <strong>{numero.format(resultado.duracao_atendimento.validas)}</strong> de <strong>{numero.format(resultado.duracao_atendimento.total_iniciados)}</strong></span><span>Cobertura <strong>{resultado.duracao_atendimento.cobertura_pct === null ? "Sem dados suficientes" : `${percentual.format(resultado.duracao_atendimento.cobertura_pct)}%`}</strong></span><span>Sem duração válida <strong>{numero.format(resultado.duracao_atendimento.sem_duracao_valida)}</strong></span></div>
              </section>
              <section className="reports-panel reports-event-card">
                <div className="reports-panel-heading"><div><p className="reports-eyebrow">CANCELAMENTOS</p><h3>Eventos no período</h3><p>Base: data do cancelamento</p></div></div>
                <strong className="reports-event-total">{numero.format(resultado.cancelamentos.no_periodo)}</strong>
                <span className="reports-event-note">{numero.format(resultado.cancelamentos.sem_data_na_coorte_criada)} registros cancelados sem data do evento na coorte de criação.</span>
              </section>
              <section className="reports-panel reports-event-card">
                <div className="reports-panel-heading"><div><p className="reports-eyebrow">RETIFICAÇÕES</p><h3>Eventos por situação</h3><p>Datas específicas de solicitação, aplicação ou rejeição</p></div></div>
                <dl className="reports-event-list">
                  <div><dt>Pendentes por solicitação</dt><dd>{numero.format(resultado.retificacoes.pendentes_por_solicitacao)}</dd></div>
                  <div><dt>Aplicadas por evento</dt><dd>{numero.format(resultado.retificacoes.aplicadas_por_evento)}</dd></div>
                  <div><dt>Rejeitadas por decisão</dt><dd>{numero.format(resultado.retificacoes.rejeitadas_por_decisao)}</dd></div>
                </dl>
                <span className="reports-event-note">{numero.format(resultado.retificacoes.sem_data_na_coorte_criada)} registros sem data de evento na coorte de criação.</span>
              </section>
            </div>
          </section>

          <section className="reports-section" aria-labelledby="reports-approach-title">
            <SectionHeading id="reports-approach-title" eyebrow="ABORDAGENS" title="Pessoas e veículos" description="Séries e distribuições próprias para cada fonte. Estes totais não representam conversão em ocorrências." />
            <div className="reports-panel-grid reports-approach-grid">
              <ApproachPanel title="Abordagens de pessoas" icon={<Users size={18} aria-hidden="true" />} result={resultado.abordagens.pessoas} />
              <ApproachPanel title="Abordagens de veículos" icon={<CarFront size={18} aria-hidden="true" />} result={resultado.abordagens.veiculos} />
            </div>
          </section>

          <footer className="reports-footer"><ShieldCheck size={15} aria-hidden="true" /><span>Exibindo apenas informações agregadas. Sem nomes, identificadores, narrativas ou localização detalhada.</span></footer>
        </>
      )}
    </main>
  );
}

function ApproachPanel({ title, icon, result }: {
  title: string;
  icon: ReactNode;
  result: ResultadoRelatorios["abordagens"]["pessoas"];
}) {
  const statusItems = result.por_status.map((item) => ({ label: rotuloCodigo(item.codigo), value: item.total }));
  const faseItems = result.por_fase.map((item) => ({ label: item.rotulo, value: item.total }));

  return (
    <section className="reports-panel reports-approach-panel" aria-label={title}>
      <div className="reports-panel-heading"><div><p className="reports-eyebrow">CADASTROS ATIVOS</p><h3>{icon}{title}</h3><p>Série mensal pela data de criação</p></div><strong className="reports-approach-total">{numero.format(result.total)}</strong></div>
      {result.excluidas_do_total_por_esta_ativa > 0 && <p className="reports-excluded-note"><Info size={14} aria-hidden="true" /> {numero.format(result.excluidas_do_total_por_esta_ativa)} registros inativos fora do total operacional.</p>}
      <MonthlyBars items={result.evolucao_mensal} label={`${title} por mês`} emptyText="Nenhuma abordagem no período." />
      <div className="reports-approach-breakdown">
        <div><h4>Status</h4><BarList items={statusItems} label={`${title}: contagem por status`} /></div>
        <div><h4>Fase</h4><BarList items={faseItems} label={`${title}: contagem por fase`} /></div>
      </div>
    </section>
  );
}
