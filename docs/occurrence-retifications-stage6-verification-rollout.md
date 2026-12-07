# Etapa 6 — Verificação, homologação e rollout (checkpoint)

**Resultado:** verificação automatizada local concluída; homologação integrada e rollout **bloqueados/pendentes**. Não houve alteração de dados ou schema no Supabase, execução de SQL, commit, push, workflow manual ou publicação.

**Repositório:** `/home/ubuntu/review-gm/frontend`, branch `feat/occurrence-rectifications`, HEAD `b687bd1` (sem commit novo). As mudanças das etapas anteriores e desta etapa permanecem locais.

## Verificações locais executadas

| Verificação | Resultado |
|---|---|
| `npm run test:retifications` | PASS — 26 testes |
| `npm run test:reports` | PASS — 12 testes |
| `npx tsc --noEmit` | PASS |
| `npm run build` | PASS; aviso conhecido de chunk principal acima de 500 kB |
| `VITE_BASE_PATH=/guarda-municipal-front-end-novo/ npm run build` | PASS — reproduz base path do Pages; mesmo aviso de chunk |
| `git diff --check` | PASS |
| Revisão estática independente das jornadas Etapas 4/5 | Concluída; sem bypass de autorização ou ponto de XSS confirmado na inspeção do front-end; não verificou o servidor/runtime |

A revisão estática identificou três ajustes de qualidade, aplicados antes da repetição dos gates: filtros de pendentes/histórico passaram de `tablist` sem implementação completa de teclado para grupo de botões com `aria-pressed`; campos da proposta e justificativa ficam bloqueados durante envio; e o roteador agora reconhece apenas `#/retificacoes`, `#/retificacoes/nova` e `#/retificacoes/fila`, em vez de aceitar prefixos inesperados. A revisão recomendou também testar horário/timestamps contra o contrato real da RPC.

A revisão não encontrou bypass de autorização no cliente, mas não comprova autorização do backend. Guardas de apresentação não substituem RLS/RPC; integridade e permissões precisam ser verificadas em homologação e no servidor.

## Estado da homologação

A consulta read-only à lista de projetos Supabase encontrou `homologacao` (`etwhrqkpwohkrvzcmewn`) com status `INACTIVE` e o projeto ativo separado (`wswezvcxfljzcttpqkch`) com status `ACTIVE_HEALTHY`. Não foi chamada ferramenta SQL, RPC ou teste contra nenhum banco. Portanto, ainda faltam testes integrados com contas sintéticas, validação de políticas/RLS, fluxos concorrentes, notificações e conferência dos registros/auditoria. Os testes locais não substituem essas evidências.

Também não foi realizado smoke test visual/browser, teste E2E, validação com leitor de tela ou teste em dispositivos móveis. A inspeção estática recomenda validar pelo menos: perfis Guarda ativo/inativo e Supervisor/Admin ativo; acesso direto às rotas; abertura de BO elegível/inelegível; pedido duplicado; retry/offline; aprovação/rejeição e conflito concorrente; mudança de formulário durante envio; operação pelo teclado/leitor de tela; valores extensos e caracteres HTML; e semântica/fuso de timestamps.

## Readiness de rollout

**Não liberar em produção ainda.** Há gates não satisfeitos: (1) homologação Supabase está pausada/inativa; (2) não existe smoke/E2E interativo aprovado; (3) permanecem alertas gerais documentados em `occurrence-retifications-data-stage3.md`, incluindo view `public.ocorrencias_estado` reportada `SECURITY DEFINER` e hardening amplo de RLS do BO; (4) testes de concorrência e notificações ainda não foram executados; (5) revisão de backend/RPC e matriz integral de autorização precisa de evidência atual em ambiente adequado.

O único workflow encontrado é `.github/workflows/deploy-pages.yml`: um `push` para `main` inicia build e publicação automática no GitHub Pages; `workflow_dispatch` também pode publicar manualmente. **Nenhum gatilho foi acionado.** Para o rollout futuro, primeiro reativar/disponibilizar homologação e completar gates; depois aprovar explicitamente a publicação e o mecanismo desejado. Evitar push a `main` antes da autorização, pois isso publica automaticamente.

## Próximas ações para concluir a etapa

1. Reativar/disponibilizar o projeto dedicado de homologação e preparar usuários/fixtures sintéticos; não usar dados reais.
2. Executar matriz de autorização e fluxos integrados transacionais (incluindo duas decisões/submissões concorrentes) e verificar estado final, auditoria e notificações, com limpeza/rollback apropriados.
3. Fazer smoke test em navegador e viewport móvel; validar teclado/leitor de tela e semântica de horários retornados pelo servidor.
4. Tratar ou aceitar formalmente os alertas de segurança/RLS como gate, coordenando compatibilidade com o BO Mobile.
5. Após aprovação explícita, planejar o rollout gradual e monitoramento; neste checkpoint não houve commit, push ou publicação.
