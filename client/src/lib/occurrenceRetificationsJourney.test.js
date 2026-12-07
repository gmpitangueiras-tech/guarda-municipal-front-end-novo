import assert from "node:assert/strict";
import test from "node:test";
import {
  buildOccurrenceRetificationHref,
  isActiveRetificationRequester,
  parseOccurrenceRetificationRoute,
} from "./occurrenceRetificationsJourney.ts";

const OCCURRENCE_ID = "123e4567-e89b-42d3-a456-426614174000";

test("somente Guardas ativos veem a jornada do solicitante", () => {
  assert.equal(isActiveRetificationRequester({ perfil: "Guarda", status: "ativo" }), true);
  assert.equal(isActiveRetificationRequester({ perfil: "guarda", status: "inativo" }), false);
  assert.equal(isActiveRetificationRequester({ perfil: "Supervisor", status: "ativo" }), false);
  assert.equal(isActiveRetificationRequester({ perfil: "Administrador", status: "ativo" }), false);
});

test("rota de criação codifica o número e valida o UUID do BO", () => {
  const href = buildOccurrenceRetificationHref(OCCURRENCE_ID, "BO 42 / especial");
  const context = parseOccurrenceRetificationRoute(href.slice(1));
  assert.equal(context.creating, true);
  assert.equal(context.occurrenceId, OCCURRENCE_ID);
  assert.equal(context.occurrenceLabel, "BO 42 / especial");
});

test("rota inválida não entrega identificador não-UUID ao formulário", () => {
  const context = parseOccurrenceRetificationRoute("#/retificacoes/nova?ocorrencia=not-a-uuid");
  assert.equal(context.creating, true);
  assert.equal(context.occurrenceId, null);
});
