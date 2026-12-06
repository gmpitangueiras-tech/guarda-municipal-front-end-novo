import {
  ErroValidacaoFiltroRelatorios,
  normalizarRelatorios,
  RespostaRelatoriosInvalidaError,
  validarFiltroRelatorios,
  type FiltroRelatorios,
  type ResultadoRelatorios,
  type TipoOcorrenciaRelatorio,
} from "./reportsSchema.ts";

export type ArgumentosRpcRelatorios = {
  p_data_inicio: string;
  p_data_fim: string;
  p_tipo_ocorrencia: TipoOcorrenciaRelatorio | null;
};

export type RespostaRpcRelatorios = {
  data: unknown;
  error: { code?: string | null } | null;
};

export type InvocarRpcRelatorios = (
  nome: "gm_relatorios_agregados",
  argumentos: ArgumentosRpcRelatorios,
) => Promise<RespostaRpcRelatorios>;

export class ErroConsultaRelatorios extends Error {
  readonly codigo: string | null;

  constructor(message: string, codigo: string | null = null) {
    super(message);
    this.name = "ErroConsultaRelatorios";
    this.codigo = codigo;
  }
}

/** Adaptador isolado para testar a fronteira e as falhas da chamada sem backend. */
export async function carregarRelatoriosViaRpc(
  filtro: FiltroRelatorios,
  invocarRpc: InvocarRpcRelatorios,
  agora: Date = new Date(),
): Promise<ResultadoRelatorios> {
  const filtroValidado = validarFiltroRelatorios(filtro, agora);

  try {
    const { data, error } = await invocarRpc("gm_relatorios_agregados", {
      p_data_inicio: filtroValidado.dataInicio,
      p_data_fim: filtroValidado.dataFim,
      p_tipo_ocorrencia: filtroValidado.tipoOcorrencia,
    });

    if (error) {
      if (error.code === "42501") {
        throw new ErroConsultaRelatorios("Seu perfil não tem permissão para consultar estes relatórios.", error.code);
      }
      if (error.code === "PGRST202") {
        throw new ErroConsultaRelatorios("O serviço de relatórios ainda não está disponível.", error.code);
      }
      throw new ErroConsultaRelatorios("Não foi possível carregar os relatórios. Tente novamente.", error.code ?? null);
    }

    return normalizarRelatorios(data, filtroValidado, agora);
  } catch (erro) {
    if (
      erro instanceof ErroConsultaRelatorios ||
      erro instanceof ErroValidacaoFiltroRelatorios ||
      erro instanceof RespostaRelatoriosInvalidaError
    ) {
      throw erro;
    }
    throw new ErroConsultaRelatorios("Não foi possível carregar os relatórios. Tente novamente.");
  }
}
