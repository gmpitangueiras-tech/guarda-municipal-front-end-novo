# Governança — Fase 7: qualidade, testes e acessibilidade

A Fase 7 adiciona uma entrada `npm test` para executar a suíte Node existente e as verificações específicas da Governança Administrativa.

## Verificações adicionadas

O teste `scripts/governance-phase7.test.mjs` verifica:

- rota protegida e referência ao perfil Administrador;
- confirmação e bloqueio de ações sensíveis;
- ausência de execução de expurgo automático e download direto de exportações;
- ausência de `localStorage`, `sessionStorage`, logs de console e senha temporária na jornada de Governança;
- semântica básica de acessibilidade, com rótulos, estados e alertas;
- limites de paginação, exportação e timeout do adaptador;
- presença das classificações de erros para sessão expirada, autorização, indisponibilidade e concorrência.

A suíte existente continua sendo executada pelo mesmo comando. Não foram adicionadas dependências de teste ou um runner de componentes, porque o repositório ainda não possui Vitest, Testing Library ou Playwright.

## Limites da validação local

A validação local não substitui a homologação da Fase 8. Ela não prova autorização no backend, RLS, comportamento de Edge Functions, refresh real de sessão, concorrência entre administradores, logout durante requisição ou uso de contas sintéticas.

Também não houve leitura ou alteração de dados remotos, aplicação de migration, mudança de RLS ou alteração de Edge Function.

## Comandos previstos

```bash
npx tsc --noEmit
npm test
git diff --check
npm run build
```
