export type RetificationRequesterProfile = {
  status: string | null;
  perfil: string | null;
};

export type RetificationRouteContext = {
  creating: boolean;
  occurrenceId: string | null;
  occurrenceLabel: string | null;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Somente controla a apresentação; RPCs continuam como autoridade final. */
export function isActiveRetificationRequester(profile: RetificationRequesterProfile): boolean {
  return profile.status === "ativo" && (profile.perfil ?? "").trim().toLowerCase() === "guarda";
}

export function buildOccurrenceRetificationHref(occurrenceId: string, occurrenceLabel: string | null): string {
  const params = new URLSearchParams({ ocorrencia: occurrenceId });
  if (occurrenceLabel?.trim()) params.set("numero", occurrenceLabel.trim());
  return `#/retificacoes/nova?${params.toString()}`;
}

export function parseOccurrenceRetificationRoute(hash: string): RetificationRouteContext {
  const [path, query = ""] = hash.replace(/^#/, "").split("?");
  const params = new URLSearchParams(query);
  const rawId = params.get("ocorrencia")?.trim() ?? "";
  return {
    creating: path === "/retificacoes/nova",
    occurrenceId: UUID_PATTERN.test(rawId) ? rawId : null,
    occurrenceLabel: params.get("numero")?.trim() || null,
  };
}
