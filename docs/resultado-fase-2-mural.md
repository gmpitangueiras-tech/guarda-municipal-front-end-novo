# Resultado da Fase 2 — camada de dados e segurança do Mural

**Data:** 6 de dezembro de 2026. **Repositório:** Novo App GM (`/home/ubuntu/work/novo-app`). **Escopo:** implementação da camada cliente tipada; sem integração da tela nesta fase.

## Implementado

Criado `client/src/lib/mural.ts` com operações para:

- Listar avisos paginados e ordenar por prioridade/data, filtrando categoria, datas e texto;
- Carregar detalhes, prévias de até dois comentários, comentários paginados e resumo de reações;
- Criar, editar e excluir avisos; incluir comentário; alternar reação;
- Marcar leitura após uma consulta de feed bem-sucedida e contar avisos não lidos.

As consultas selecionam colunas explícitas. O feed carrega autor e prévias de comentários com relações PostgREST e reações em lote paginado, evitando consultas por aviso/comentário. A identidade usada em gravações é obtida por `getAuthenticatedProfile()` (`gm_my_profile`), nunca de um `profileId` recebido da tela. O cliente Supabase normal é usado; a autorização final continua nas policies existentes.

A busca limita e normaliza a entrada, retirando operadores, curingas e delimitadores antes de formar o `.or()` PostgREST. Datas, categoria, título, conteúdo e comentário são validados. O comentário respeita 1.000 caracteres. O contrato ativo não define máximos de título/conteúdo; o frontend aplica limites preventivos de 180 e 20.000 caracteres, respectivamente, sem afirmar que sejam constraints de banco.

A publicação chama `gm_emit_notification` somente após o `INSERT` confirmado. O resultado distingue aviso persistido de falha da notificação, inclusive em exceção de rede, para não induzir uma publicação duplicada.

## Decisões de segurança e divergências

- A função legada `get_unread_mural_count(p_usuario_id)` foi inspecionada e **não é chamada**: ela é `SECURITY DEFINER`, recebe um ID de usuário como argumento e não concede execução a `authenticated`. A contagem nova lê o marcador do próprio perfil sob RLS e usa `count: exact, head: true` no feed, sem baixar todos os avisos. Como `criado_em` é timestamp sem fuso e `lido_em` é timestamptz, o limite é convertido para `America/Sao_Paulo` antes do filtro.
- A unicidade `(aviso_id, usuario_id)` da migration da Fase 1 impede reações duplicadas no banco. Como não existe policy de `UPDATE` para reações, não se usa `upsert`: a troca remove e insere, trata a violação `23505` e tenta convergir por releitura. Isso protege a unicidade, mas a troca não é uma transação atômica entre dispositivos; uma garantia estrita de alternância atômica exigiria RPC específica e autorizada. Nenhuma RPC/migration adicional foi criada ou aplicada nesta fase.
- Upload, exclusão e leitura de anexos não foram implementados; permanecem na Fase 3. Nenhum caminho de Storage público foi criado.
- A tela `Mural.tsx` segue deliberadamente desconectada da camada de dados; não foi apresentada como funcional antes da fase de integração visual.

## Verificações e limites

- `npx tsc --noEmit` — passou.
- `npm run build` — passou. O Vite manteve o aviso existente de chunk principal acima de 500 kB (513,51 kB).
- `git diff --check` — passou.
- O Supabase ativo foi inspecionado somente por consultas de metadados; não houve gravação, alteração de schema, migration adicional, teste com conteúdo operacional nem chamada de RPC de contagem insegura.
- A consulta integrada com uma sessão autenticada não foi homologada. A Fase 0 registrou que o Mural não tinha avisos para validação visual. Permanecem pendentes testes com contas de homologação para feed, permissões, comentários, reações, contagem e notificação.
- O BO Mobile foi mantido como referência somente leitura. Não houve commit, push ou publicação.

## Arquivos desta fase

- Camada de dados: `client/src/lib/mural.ts`.
- Este relatório: `docs/resultado-fase-2-mural.md`.
