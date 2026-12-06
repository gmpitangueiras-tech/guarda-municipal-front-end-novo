import { supabase } from "@/lib/supabase";
import {
  carregarRelatoriosViaRpc,
  ErroConsultaRelatorios,
} from "./reportsRpc";
import { validarFiltroRelatorios, type FiltroRelatorios } from "./reportsSchema";

export * from "./reportsSchema";
export { ErroConsultaRelatorios } from "./reportsRpc";

/**
 * Busca somente o agregado autorizado pelo servidor. O cliente não envia IDs,
 * perfil, autor, equipe, status nem escopo; o Supabase usa a sessão corrente.
 */
export async function carregarRelatorios(filtro: FiltroRelatorios) {
  validarFiltroRelatorios(filtro);
  const cliente = supabase;
  if (!cliente) {
    throw new ErroConsultaRelatorios("O serviço de relatórios não está disponível.");
  }

  return carregarRelatoriosViaRpc(filtro, async (nome, argumentos) => {
    const { data, error } = await cliente.rpc(nome, argumentos);
    return { data, error };
  });
}
