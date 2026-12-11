import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import brasaoUrl from "@/assets/brasao-guarda-pitangueiras.png";
import type { ResultadoRelatorios } from "./reportsSchema";
import { obterRelatorioCatalogo, resumoRelatorio } from "./reportsCatalog";

const INK: [number, number, number] = [0, 0, 0];
const RULE: [number, number, number] = [45, 45, 45];
const SOFT_RULE: [number, number, number] = [125, 125, 125];
const TIMEZONE = "America/Sao_Paulo";

function dataCivil(valor: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", dateStyle: "short" }).format(new Date(`${valor}T12:00:00Z`));
}

function dataHora(valor: Date) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: TIMEZONE, dateStyle: "short", timeStyle: "short" }).format(valor);
}

async function carregarDataUrl(url: string) {
  const response = await fetch(url);
  if (!response.ok) return null;
  const blob = await response.blob();
  return new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

async function hashDocumento(valor: string) {
  const bytes = new TextEncoder().encode(valor);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
}

function numero(valor: number) {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(valor);
}

export type MetadadosPdfRelatorio = {
  nomeArquivo: string;
  titulo: string;
  hash: string;
  emitidoEm: string;
};

export async function exportarRelatorioPdf(relatorioId: string, dados: ResultadoRelatorios): Promise<MetadadosPdfRelatorio> {
  const catalogo = obterRelatorioCatalogo(relatorioId);
  if (!catalogo?.suportado) throw new Error(catalogo?.motivoIndisponivel ?? "Este relatório não está disponível para exportação.");

  const resumo = resumoRelatorio(relatorioId, dados);
  const emitido = new Date();
  const periodo = `${dataCivil(dados.periodo.data_inicio)} a ${dataCivil(dados.periodo.data_fim)}`;
  const hash = await hashDocumento(JSON.stringify({ versao: dados.versao, relatorioId, periodo, dados }));
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  const docComTabela = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const footerLimit = pageHeight - 19;
  const logo = await carregarDataUrl(brasaoUrl);
  let y = 40;

  doc.setProperties({
    title: resumo.titulo,
    author: "Guarda Municipal de Pitangueiras/PR",
    subject: "Relatório gerencial — Guarda Municipal de Pitangueiras/PR",
    keywords: `Guarda Municipal, Relatório, ${resumo.titulo}`,
    creator: "Sistema de Registro de Ocorrências — Guarda Municipal de Pitangueiras/PR",
  });

  const marcaDagua = () => {
    doc.setTextColor(185, 185, 185);
    doc.setFont("times", "bold");
    doc.setFontSize(25);
    doc.text("CÓPIA OFICIAL - GUARDA MUNICIPAL DE PITANGUEIRAS/PR", pageWidth / 2, pageHeight / 2, { align: "center", angle: 45 });
    doc.setTextColor(...INK);
  };

  const cabecalho = (pagina: number) => {
    doc.setPage(pagina);
    marcaDagua();
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.55);
    doc.line(margin, 4, pageWidth - margin, 4);
    if (logo) {
      try { doc.addImage(logo, "PNG", margin + 1, 6, 21, 21, undefined, "FAST"); } catch { doc.rect(margin + 1, 6, 21, 21); }
    }
    const centro = pageWidth / 2;
    doc.setTextColor(...INK);
    doc.setFont("times", "bold");
    doc.setFontSize(8.5);
    doc.text("GUARDA MUNICIPAL DE PITANGUEIRAS/PR", centro, 9, { align: "center" });
    doc.setFontSize(7.2);
    doc.text("REGISTRO OPERACIONAL", centro, 15, { align: "center" });
    doc.setFontSize(9);
    doc.text("RELATÓRIO GERENCIAL", centro, 21, { align: "center" });
    doc.setFont("courier", "normal");
    doc.setFontSize(6.2);
    doc.text(doc.splitTextToSize(resumo.titulo.toUpperCase(), 92).slice(0, 2), centro, 26, { align: "center" });
    const rightX = pageWidth - margin - 35;
    doc.setDrawColor(...SOFT_RULE);
    doc.setLineWidth(0.25);
    doc.line(rightX - 3, 6, rightX - 3, 27);
    doc.setFont("courier", "bold");
    doc.setFontSize(6.2);
    doc.text("PERÍODO", rightX, 9);
    doc.setFont("courier", "normal");
    doc.setFontSize(5.6);
    doc.text(doc.splitTextToSize(periodo, 33).slice(0, 2), rightX, 14);
    doc.setFontSize(5.4);
    doc.text(`EMISSÃO ${dataCivil(emitido.toISOString().slice(0, 10))}`, rightX, 25);
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.55);
    doc.line(margin, 31, pageWidth - margin, 31);
    doc.setLineWidth(0.2);
    doc.line(margin, 32.2, pageWidth - margin, 32.2);
  };

  const rodape = (pagina: number, total: number) => {
    doc.setPage(pagina);
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.45);
    doc.line(margin, pageHeight - 15, pageWidth - margin, pageHeight - 15);
    doc.setTextColor(...INK);
    doc.setFont("courier", "normal");
    doc.setFontSize(5.8);
    doc.text("GUARDA MUNICIPAL DE PITANGUEIRAS/PR  |  SISTEMA DE REGISTRO DE OCORRÊNCIAS", margin, pageHeight - 10);
    doc.text(`EMITIDO EM ${dataHora(emitido)}`, pageWidth - margin, pageHeight - 10, { align: "right" });
    doc.setFont("courier", "bold");
    doc.text(`PÁGINA ${pagina} DE ${total}`, pageWidth / 2, pageHeight - 5, { align: "center" });
  };

  const novaPagina = () => { doc.addPage(); y = 40; cabecalho(doc.getCurrentPageInfo().pageNumber); };
  const garantirEspaco = (altura: number) => { if (y + altura > footerLimit) novaPagina(); };
  const tituloSecao = (texto: string) => {
    garantirEspaco(11);
    doc.setTextColor(...INK);
    doc.setFont("times", "bold");
    doc.setFontSize(8.5);
    doc.text(texto.toUpperCase(), pageWidth / 2, y + 4, { align: "center" });
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.3);
    doc.line(margin, y + 6.2, pageWidth - margin, y + 6.2);
    y += 9;
  };

  cabecalho(1);
  tituloSecao("Identificação do relatório");
  doc.setFont("courier", "normal");
  doc.setFontSize(8);
  doc.text(`RELATÓRIO: ${resumo.titulo.toUpperCase()}`, margin, y + 3);
  doc.text(`PERÍODO: ${periodo}`, margin, y + 8);
  y += 15;

  tituloSecao("Indicadores agregados");
  const rows = resumo.linhas.map(([label, value]) => [label, value]);
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, top: 38, bottom: 18 },
    theme: "grid",
    head: [["INDICADOR", "VALOR"]],
    body: rows.length ? rows : [["Nenhum indicador disponível", "—"]],
    styles: { font: "courier", fontSize: 7.2, textColor: INK, cellPadding: 2, lineColor: RULE, lineWidth: 0.18, overflow: "linebreak", valign: "middle" },
    headStyles: { fillColor: [255, 255, 255], textColor: INK, font: "courier", fontStyle: "bold", fontSize: 6.8, lineColor: RULE, lineWidth: 0.3 },
    columnStyles: { 0: { cellWidth: contentWidth * 0.62 }, 1: { cellWidth: contentWidth * 0.38 } },
    didDrawPage: (info) => cabecalho(info.doc.internal.getCurrentPageInfo().pageNumber),
  });
  y = (docComTabela.lastAutoTable?.finalY ?? y) + 6;

  if (relatorioId === "por-tipo") {
    tituloSecao("Distribuição por tipo de ocorrência");
    autoTable(doc, { startY: y, margin: { left: margin, right: margin, top: 38, bottom: 18 }, theme: "grid", head: [["NATUREZA", "TOTAL", "%"]], body: dados.ocorrencias.por_tipo.map((item) => [item.rotulo, numero(item.total), item.percentual === null ? "—" : `${item.percentual.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`]), styles: { font: "courier", fontSize: 6.8, textColor: INK, cellPadding: 1.7, lineColor: RULE, lineWidth: 0.18 }, headStyles: { fillColor: [255, 255, 255], textColor: INK, font: "courier", fontStyle: "bold" }, didDrawPage: (info) => cabecalho(info.doc.internal.getCurrentPageInfo().pageNumber) });
    y = (docComTabela.lastAutoTable?.finalY ?? y) + 5;
  }
  if (["executivo", "tendencias"].includes(relatorioId)) {
    tituloSecao("Evolução mensal observada");
    autoTable(doc, { startY: y, margin: { left: margin, right: margin, top: 38, bottom: 18 }, theme: "grid", head: [["MÊS", "OCORRÊNCIAS"]], body: dados.ocorrencias.evolucao_mensal.map((item) => [item.mes, numero(item.total)]), styles: { font: "courier", fontSize: 6.8, textColor: INK, cellPadding: 1.7, lineColor: RULE, lineWidth: 0.18 }, headStyles: { fillColor: [255, 255, 255], textColor: INK, font: "courier", fontStyle: "bold" }, didDrawPage: (info) => cabecalho(info.doc.internal.getCurrentPageInfo().pageNumber) });
    y = (docComTabela.lastAutoTable?.finalY ?? y) + 5;
  }
  if (relatorioId.startsWith("abordagens")) {
    const fontes = relatorioId === "abordagens-pessoas" ? [["Pessoas", dados.abordagens.pessoas]] : relatorioId === "abordagens-veiculos" ? [["Veículos", dados.abordagens.veiculos]] : [["Pessoas", dados.abordagens.pessoas], ["Veículos", dados.abordagens.veiculos]];
    for (const [nome, abordagem] of fontes as Array<[string, ResultadoRelatorios["abordagens"]["pessoas"]]>) {
      tituloSecao(`Abordagens de ${String(nome).toLowerCase()}`);
      autoTable(doc, { startY: y, margin: { left: margin, right: margin, top: 38, bottom: 18 }, theme: "grid", head: [["DIMENSÃO", "TOTAL"]], body: [["Total operacional", numero(abordagem.total)], ...abordagem.por_status.map((item) => [`Status: ${item.codigo}`, numero(item.total)]), ...abordagem.por_fase.map((item) => [`Fase: ${item.rotulo}`, numero(item.total)])], styles: { font: "courier", fontSize: 6.8, textColor: INK, cellPadding: 1.7, lineColor: RULE, lineWidth: 0.18 }, headStyles: { fillColor: [255, 255, 255], textColor: INK, font: "courier", fontStyle: "bold" }, didDrawPage: (info) => cabecalho(info.doc.internal.getCurrentPageInfo().pageNumber) });
      y = (docComTabela.lastAutoTable?.finalY ?? y) + 5;
    }
  }

  garantirEspaco(18);
  tituloSecao("Notas de segurança e escopo");
  doc.setFont("times", "normal");
  doc.setFontSize(8);
  doc.text(doc.splitTextToSize(resumo.observacao, contentWidth), margin, y + 3, { lineHeightFactor: 1.25 });
  y += 13;
  doc.setFont("courier", "normal");
  doc.setFontSize(6.5);
  doc.text(`HASH SHA-256 DO DOCUMENTO: ${hash}`, margin, Math.min(y + 3, footerLimit - 2));
  const totalPaginas = doc.getNumberOfPages();
  for (let pagina = 1; pagina <= totalPaginas; pagina += 1) rodape(pagina, totalPaginas);
  doc.save(`Relatorio_${relatorioId}_${dados.periodo.data_inicio}_${dados.periodo.data_fim}.pdf`);
  return { nomeArquivo: `Relatorio_${relatorioId}_${dados.periodo.data_inicio}_${dados.periodo.data_fim}.pdf`, titulo: resumo.titulo, hash, emitidoEm: dataHora(emitido) };
}
