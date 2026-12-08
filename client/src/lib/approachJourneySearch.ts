import { searchApproachIdentity, type IdentitySuggestion, type RpcCaller } from "./approachJourneyContracts.ts";

export type SearchState = "idle" | "waiting" | "searching";

type SearchExecutor = (query: string, signal: AbortSignal) => Promise<IdentitySuggestion[]>;

export function createApproachIdentitySearch(options: { execute?: SearchExecutor; call?: RpcCaller; delayMs?: number } = {}) {
  const delayMs = Math.max(0, Math.min(1000, options.delayMs ?? 300));
  const execute = options.execute ?? ((query: string) => {
    if (!options.call) throw new Error("Serviço de busca indisponível.");
    return searchApproachIdentity(options.call, query);
  });
  let timer: ReturnType<typeof setTimeout> | null = null;
  let controller: AbortController | null = null;
  let sequence = 0;
  let pendingResolve: ((value: IdentitySuggestion[]) => void) | null = null;

  function cancel(): void {
    sequence += 1;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    controller?.abort();
    controller = null;
    pendingResolve?.([]);
    pendingResolve = null;
  }

  function search(query: string): Promise<IdentitySuggestion[]> {
    cancel();
    const current = ++sequence;
    const normalized = query.trim();
    if (normalized.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().length < 3) return Promise.resolve([]);
    return new Promise((resolve, reject) => {
      pendingResolve = resolve;
      timer = setTimeout(async () => {
        timer = null;
        pendingResolve = null;
        if (current !== sequence) return resolve([]);
        controller = new AbortController();
        try {
          const result = await execute(normalized, controller.signal);
          if (current === sequence) resolve(result);
          else resolve([]);
        } catch (error) {
          if (current !== sequence || (error instanceof DOMException && error.name === "AbortError")) resolve([]);
          else reject(error);
        } finally {
          if (current === sequence) controller = null;
        }
      }, delayMs);
    });
  }

  return { search, cancel };
}
