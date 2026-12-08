import type { ApproachDraftFields } from "./approachJourneyApi.ts";

export type DraftSaveResult = { id: string; atualizadoEm: string | null };
export type DraftSave = (fields: ApproachDraftFields) => Promise<DraftSaveResult>;

export function createApproachDraftAutosave(options: { save: DraftSave; delayMs?: number }) {
  const delayMs = Math.max(0, Math.min(3000, options.delayMs ?? 500));
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: ApproachDraftFields = {};
  let waiters: Array<{ resolve: (value: DraftSaveResult) => void; reject: (error: unknown) => void }> = [];
  let saving: Promise<DraftSaveResult> | null = null;

  function schedule(fields: ApproachDraftFields): Promise<DraftSaveResult> {
    pending = { ...pending, ...fields };
    if (timer !== null) clearTimeout(timer);
    const promise = new Promise<DraftSaveResult>((resolve, reject) => waiters.push({ resolve, reject }));
    timer = setTimeout(() => { timer = null; void flush(); }, delayMs);
    return promise;
  }

  async function flush(): Promise<DraftSaveResult> {
    if (saving) return saving;
    const fields = pending;
    pending = {};
    if (!Object.keys(fields).length) {
      const empty = Promise.reject(new Error("Nenhuma resposta válida para salvar."));
      empty.catch(() => undefined);
      return empty;
    }
    const currentWaiters = waiters;
    waiters = [];
    saving = options.save(fields).then((result) => {
      currentWaiters.forEach((waiter) => waiter.resolve(result));
      return result;
    }).catch((error) => {
      currentWaiters.forEach((waiter) => waiter.reject(error));
      throw error;
    }).finally(() => {
      saving = null;
      if (Object.keys(pending).length) void flush();
    });
    return saving;
  }

  function cancel(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    pending = {};
    const currentWaiters = waiters;
    waiters = [];
    currentWaiters.forEach((waiter) => waiter.reject(new Error("Salvamento cancelado.")));
  }

  return { schedule, flush, cancel };
}
