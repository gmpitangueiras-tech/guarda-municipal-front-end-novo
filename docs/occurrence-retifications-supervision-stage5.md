# Etapa 5 — Fila e decisão de supervisão (checkpoint)

**Estado:** tela da fila Supervisor/Admin implementada localmente, integrada à navegação autenticada e validada por testes, TypeScript e build. **Nenhuma alteração ou teste foi feito no Supabase nesta etapa.** A validação visual interativa não foi realizada.

**Repositório:** `/home/ubuntu/review-gm/frontend`, branch `feat/occurrence-rectifications`. Não houve commit, push ou publicação.

## Fluxo entregue

- Rota `#/retificacoes/fila`, com apresentação do link no menu “Mais” somente a Supervisores/Administradores ativos. A checagem de interface é apenas conveniência; as RPCs existentes permanecem autoridade de autorização.
- Abas de pendentes e histórico, listagem paginada com cursor, atualização manual, estados de carregamento/vazio/erro, indicação offline e sincronização da aba com URL, inclusive ao navegar no histórico do navegador.
- Abertura de detalhe por `pedido=<UUID>` e leitura do diff/justificativa/resumo minimizado de envolvidos por `getOccurrenceRetificationDetail`. Os dados são projetados pelas RPCs gerenciais existentes; a tela não consulta nem grava diretamente nas tabelas.
- Comparação legível entre valor original e proposto para campos permitidos; apresentação dos envolvidos originais e propostos e, quando existente, da decisão anterior.
- Aprovação e rejeição apenas para pedido pendente na aba de pendentes. A rejeição requer motivo com no mínimo 10 caracteres após `trim`; ambas as decisões exigem confirmação explícita, conexão ativa e usam os wrappers `approveOccurrenceRetification`/`rejectOccurrenceRetification`.
- Ações sujeitas a bloqueio contra duplo clique e revalidação do lado servidor de papel ativo, conflito de interesse, estado e versão. Conflito/estado obsoleto gera atualização do detalhe e da fila. A decisão atômica e o registro de auditoria continuam responsabilidade das RPCs/migrations existentes.
- Estilos responsivos específicos da fila adicionados à folha da jornada, sem substituir os estilos anteriores.

## Arquivos principais

- `client/src/pages/OccurrenceRetificationQueue.tsx` e `client/src/pages/OccurrenceRetifications.css`: fila, detalhe, diff e ações.
- `client/src/App.tsx`, `client/src/components/AuthenticatedAppShell.tsx` e `client/src/components/DashboardBottomNav.tsx`: roteamento autenticado, identificação da página ativa e acesso gerencial no menu.
- `client/src/lib/occurrenceRetifications.ts`: wrappers/tipos de leitura e decisão usados pela interface, sem mudança de contrato nesta etapa.

## Validações locais

- `npm run test:retifications`: **26 testes passaram**, sem falhas. A suíte cobre os contratos/domínio e wrappers de dados existentes; não é teste de componente/browser da fila.
- `npx tsc --noEmit`: **passou**.
- `npm run build`: **passou**. Vite reporta o aviso já conhecido de chunk principal acima de 500 kB; não é falha de build.
- `git diff --check`: **passou** antes da última alteração pontual de sincronização de aba/URL; repetir na conferência final.
- Não foi executado smoke test interativo, teste de ponta a ponta, nem chamada a RPC/Supabase nesta etapa.

## Limites e pendências

1. Fazer revisão estática/funcional da fila e smoke test com contas e dados sintéticos autorizados antes de conectar/publicar a UI; validar contraste, foco, confirmação e navegação em viewport móvel e desktop.
2. Adicionar testes automatizados específicos da interface da fila, especialmente seleção via query, mudança de aba, concorrência de refresh/paginação e respostas obsoletas; a suíte atual não monta o componente.
3. A Etapa 3 continua registrando alertas de segurança gerais sem correção nesta etapa: view `public.ocorrencias_estado` reportada como `SECURITY DEFINER`, avisos gerais de funções/`search_path`, proteção contra senhas comprometidas e hardening amplo de RLS do BO. Consultar `occurrence-retifications-data-stage3.md`; esta entrega não resolve tais alertas.
4. Testes concorrentes de idempotência e corrida de decisões permanecem recomendados em ambiente adequado. As validações realizadas nesta etapa foram locais.

**Checkpoint de escopo:** nenhuma migration foi aplicada ou executada, nenhum teste foi rodado contra o Supabase, e não houve commit, push ou publicação. A próxima etapa deve incluir revisão de segurança/compatibilidade e smoke test antes de qualquer publicação.
