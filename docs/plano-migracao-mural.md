# Plano de ação executável — migração e redesenho do Mural

**Objetivo:** migrar o Mural de Avisos do BO Mobile para uma tela nativa, responsiva e acessível do Novo App GM, preservando os dados existentes e modernizando a experiência.

**Repositórios de referência:** Novo App GM em `/home/ubuntu/work/novo-app` (origin `gmpitangueiras-tech/guarda-municipal-front-end-novo`, base observada `a0da135`); BO Mobile em `/home/ubuntu/work/bomobile` (base observada `5711997`). Antes de começar, o agente deve confirmar os caminhos, branches, commits e `git status`; esses commits são referências desta tarefa, não uma licença para sobrescrever alterações posteriores.

## Instrução pronta para o agente implementador

> Implemente o Mural de Avisos como funcionalidade nativa do Novo App GM, no repositório `/home/ubuntu/work/novo-app`. Use `/home/ubuntu/work/bomobile` somente como referência de comportamento; não altere, formate, publique nem faça commit nesse repositório. Antes de codificar, faça inspeção somente leitura do schema, das policies e do bucket do Mural no Supabase ativo. Não refatore a RLS geral, não use service-role no navegador e não publique arquivos do Storage. Preserve os registros existentes. Construa a interface em React/TypeScript seguindo o shell e os padrões de mídia privada do Novo App. Implemente o escopo, os testes e os critérios deste plano. Se faltar tabela, coluna, policy ou autorização específica, pare e apresente uma proposta de migration estritamente limitada ao Mural; não aplique mudanças no banco ativo nem publique o app sem autorização explícita. Ao concluir, informe arquivos alterados, verificações executadas, riscos/pendências e se o teste foi feito em ambiente seguro.

## Escopo funcional

A primeira versão deve substituir o uso do Mural legado para:

- Consultar avisos publicados em feed paginado, ordenado por prioridade e depois por data de publicação mais recente.
- Filtrar por categoria, intervalo de datas e texto no título/conteúdo. O contrato de categorias compatibilizado no banco contempla `noticia`, `procurado`, `desaparecido`, `ordem_servico`, `alerta` e `informativo`.
- Abrir o aviso completo, incluindo autor, data, localização/tag quando preenchidas, prioridade e anexos de imagem.
- Permitir publicação, edição e exclusão somente para os perfis autorizados pela regra vigente de supervisão/gestão. A autorização definitiva deve continuar no servidor; ocultar botões no cliente não é controle de acesso.
- Permitir comentários e uma reação por usuário por aviso. Reações existentes: curtir, visualizar, alerta, confirmar e dúvida.
- Marcar a leitura do Mural por usuário e exibir a quantidade de avisos não lidos se o modelo existente permitir fazê-lo sem leitura integral de todos os avisos.
- Enviar notificação de novo aviso pelo mecanismo existente, com destino para a rota nativa `#/mural`.
- Anexar imagens opcionais mantendo o bucket privado. O modelo atual do Novo App limita cada objeto a 1 MiB; a interface deve explicar recusas e nunca descartar arquivos silenciosamente.

Compartilhamento do aviso pelo menu nativo do aparelho é complementar. Pode ser entregue depois do fluxo principal se ameaçar o prazo ou exigir permissões adicionais. Não implementar modo offline, editor rico, anexos não-imagem, publicação pública, relatórios ou administração geral nesta etapa.

## Fase 0 — confirmar estado e contrato de dados

1. Confirmar os commits e árvores de trabalho dos dois repositórios. Não restaurar nem resetar alterações locais caso o estado seja diferente do documentado acima.
2. Ler o módulo legado `js/modules/mural.js` e o hardening `supabase/migrations/20261025162300_v74_rls_storage_hardening.sql`. O código legado usa `mural_avisos`, `mural_comentarios`, `mural_leituras` e a tabela escrita como `mural_reações` (com acento). Não confiar no nome/colunas só pelo código: confirmar os objetos reais no banco.
3. Fazer inspeção somente leitura do projeto Supabase configurado para o Novo App: colunas e tipos, chaves/índices, FKs e comportamento de exclusão; RLS habilitada/forçada, policies e grants das quatro tabelas; bucket `anexos`, limites de tamanho/MIME e policies de `storage.objects`; assinatura e comportamento de `gm_emit_notification` para `p_event = 'new_mural'`.
4. Registrar em comentário de implementação ou na resposta final o que foi confirmado. A migration v74 versionada declara policies próprias do Mural e torna `anexos` privado, mas não contém a criação original completa das tabelas. Portanto, a referência no repositório não substitui a inspeção do Supabase ativo.
5. Se as tabelas, RPC e policies existentes já suportarem o fluxo, reutilizá-las sem migration. Se houver lacuna, interromper as gravações e propor uma migration aditiva limitada aos objetos e ações do Mural. Não mexer em policies de ocorrências, abordagens, usuários ou em regras gerais de RLS. Não aplicar migration no Supabase ativo como parte automática deste plano.

**Regra de acesso de referência:** na migration v74, `gm_is_manager()` retorna verdadeiro para perfis ativos de Supervisor ou Administrador. As policies do Mural autorizam leitura a perfil ativo; publicação, edição e exclusão a manager; comentário e reação conforme o usuário autenticado. Confirmar que a política ativa ainda corresponde a esse contrato antes de codificar.

## Fase 1 — desenho e integração de navegação

1. Criar a rota protegida `#/mural` no roteador de `client/src/App.tsx`. Incluir a nova tela em todos os pontos que distinguem rotas protegidas: leitura de hash, restauração de sessão, redirecionamento após logout e renderização dentro de `AuthenticatedAppShell`.
2. Adicionar “Mural de avisos” ao painel “Mais” de `client/src/components/DashboardBottomNav.tsx`, sem acrescentar outro item à barra inferior principal. Atualizar o tipo de página ativa se necessário.
3. Atualizar `notificationDestination` em `client/src/pages/Dashboard.tsx`: notificações `new_mural` ou com indicação/link de Mural devem abrir `#/mural`, não cair no destino genérico de Consulta. Manter os destinos já existentes de ocorrências e abordagens.
4. Redesenhar a tela para combinar com a identidade visual e os componentes do Novo App: cabeçalho e filtros compactos; cartões editoriais com categoria, prioridade identificada por texto/ícone, título, resumo, autor e horário; detalhe em modal/painel responsivo; formulário claro para criar/editar; estados de carregamento, lista vazia, erro, atualização e falta de conexão.
5. Usar componentes e tokens CSS existentes, ícones `lucide-react`, navegação por teclado e `aria-label`/`aria-live` apropriados. Não portar o HTML montado por concatenação do legado. Todo conteúdo de usuário deve ser renderizado como texto React, nunca como HTML confiável.

## Fase 2 — camada de dados e segurança

1. Concentrar o acesso ao banco em `client/src/lib/mural.ts`, com tipos TypeScript para aviso, anexo, comentário, reação e filtros. Selecionar apenas colunas necessárias; evitar `select('*')`.
2. Implementar operações pequenas e tipadas: listar/paginar avisos; carregar detalhe e interações; criar/editar/excluir aviso; adicionar comentário; alternar reação; marcar leitura e consultar total não lido. Identidade do autor/usuário deve vir da sessão Supabase, nunca de um ID enviado pelo formulário como autoridade.
3. Evitar o padrão N+1 do legado (consultas separadas por aviso para comentários, reações e autores). Para cada página, carregar os avisos e buscar os dados relacionados em lote, ou usar RPC existente/estritamente necessária. Limitar comentários no cartão a dois; carregar o restante sob demanda e com paginação/limite.
4. Implementar a regra de reação como no legado: no máximo uma reação por perfil e aviso; selecionar a reação ativa deve removê-la; escolher outra deve substituir a anterior. Tratar concorrência/constraint no servidor e atualizar a interface após confirmação.
5. Validar título e conteúdo obrigatórios, comprimento máximo compatível com o schema, categoria permitida e intervalo de datas. Escapar/normalizar o texto usado em busca. Não interpolar termos arbitrários em filtros PostgREST `.or()` sem tratamento.
6. Para publicação, usar `gm_emit_notification` com o contrato confirmado no preflight. Chamar somente depois do INSERT confirmado; se a RPC falhar, informar que o aviso foi publicado e que a notificação não pôde ser emitida, sem induzir o usuário a publicar duplicado.
7. Não alterar diretamente a tabela `notificacoes` pelo cliente e não criar uma segunda lógica paralela de notificações. Usar a notificação já existente e a rota nativa implementada na Fase 1.

## Fase 3 — anexos privados

1. Reutilizar os padrões de `client/src/components/occurrences/OccurrenceAttachments.tsx`, `client/src/lib/attachmentPolicy.ts` e `client/src/components/PrivateRecordThumbnail.tsx`: imagem opcional, validação MIME/extensão, redução para no máximo 1 MiB por objeto, prévia local e revogação de URLs `blob:`.
2. Guardar no banco somente o caminho do objeto e metadados estritamente necessários. Usar prefixo de usuário/registro compatível com a policy verificada no preflight; nunca gerar URL pública. Para visualizar, baixar com a sessão autenticada e apresentar blob temporário ou URL assinada de curta duração, revogando-a ao fechar/trocar o aviso.
3. Limitar o número de imagens por publicação a um valor explícito no código e na interface (padrão inicial sugerido: até 6). Não usar a promessa “ilimitado” do legado. Validar o limite também no fluxo de seleção, não apenas na apresentação.
4. Se o upload falhar após a gravação do aviso, manter o aviso e permitir reenviar apenas as imagens pendentes. Se a publicação falhar depois do upload, limpar objetos órfãos de forma segura; excluir arquivos antigos somente após confirmar o fluxo de edição/exclusão e a autorização de Storage.
5. Antes de permitir edição ou exclusão de fotos existentes, verificar o esquema de anexos legado. Se ele não registrar proprietário do objeto, não tentar apagar em lote com privilégio elevado. Reportar órfãos em vez de fazer remoção destrutiva não autorizada.

## Fase 4 — implementação de componentes

Organizar o código sob `client/src/pages/Mural.tsx`, `client/src/lib/mural.ts` e componentes focados, por exemplo `client/src/components/mural/MuralCard.tsx`, `MuralFilters.tsx`, `MuralComposer.tsx`, `MuralComments.tsx` e `MuralMediaViewer.tsx`. Ajustar nomes conforme a organização encontrada; evitar criar abstrações genéricas desnecessárias.

A página deve preservar filtros ao paginar e oferecer botão “Atualizar” sem limpar a lista atual em caso de erro. Evitar resultados obsoletos quando filtros mudam rapidamente (cancelamento lógico, `AbortController` se compatível ou token de requisição). O formulário deve bloquear envio duplicado, manter rascunho durante falha de upload e fornecer feedback de sucesso/erro acessível. Exclusão exige confirmação e deve respeitar o comportamento FK verificado no preflight.

Ao entrar no Mural, marcar como lidos somente depois de uma consulta bem-sucedida; atualizar o badge após isso. Não reproduzir a contagem ineficiente do legado que lê todos os IDs/data de avisos. Preferir uma contagem exata filtrada ou pequena RPC restrita, apenas se necessária e aprovada.

## Fase 5 — testes e homologação segura

Não criar posts, comentários, reações ou arquivos de teste no ambiente operacional. Usar projeto/ambiente de homologação e contas de teste; se isso não estiver disponível, entregar as validações de build e um roteiro manual, deixando claro que a homologação integrada ficou pendente.

Executar pelo menos:

- `npm run build`, `npx tsc --noEmit` e `git diff --check`.
- Guarda ativo: consegue consultar, filtrar, abrir detalhes, comentar e reagir; não consegue publicar, editar ou excluir.
- Supervisor ativo e Administrador ativo: operações administrativas disponíveis na UI e aceitas pelo Supabase; testar também chamada direta que tente burlar o cliente e confirmar rejeição para perfil sem permissão.
- Perfil inativo ou sem sessão: não consegue abrir dados nem gravar operações.
- Busca/categoria/período/paginação: resultados corretos, datas inicial/final validadas e estado vazio/erro recuperável.
- Reação repetida alterna entre selecionar/remover; duas reações não coexistem para o mesmo usuário e aviso.
- Comentário vazio e acima do limite são recusados; texto com `<script>`, tags HTML e caracteres especiais aparece como texto e não executa.
- Upload: imagem válida até 1 MiB, imagem maior redimensionada ou recusada com mensagem, MIME inválido recusado, upload falho sem duplicar aviso, leitura sem URL pública e revogação das URLs temporárias.
- Publicação: aviso é persistido uma vez; notificação é emitida uma vez via RPC; abrir a notificação leva a `#/mural`.
- Falha de rede durante refresh preserva os dados previamente carregados; logout remove a tela protegida.

## Fase 6 — revisão e entrega

1. Revisar o diff para garantir que não houve alterações a `/home/ubuntu/work/bomobile`, policies gerais, configurações de autenticação, tokens, secrets, dados operacionais ou links públicos de Storage.
2. Se houver migration proposta, entregar o SQL e explicar a lacuna e o teste em homologação; aguardar autorização explícita antes de aplicá-la no Supabase ativo.
3. Entregar resumo funcional, caminhos dos arquivos, testes executados/resultados, migrations (se houver), pendências e instruções para homologação. Não fazer commit, push ou publicação Pages automaticamente; solicitar autorização para essas ações se forem desejadas.

## Critérios de conclusão

A migração está pronta para homologação quando o acesso `#/mural` está protegido e disponível no menu “Mais”; o feed, filtros, detalhes, comentários, reações, publicação e anexos cobertos neste escopo funcionam em mobile e desktop; as permissões são negadas pelo Supabase para perfis não autorizados; nenhum anexo é público; notificações abrem o destino certo; os dados existentes são preservados; as verificações de build/tipos/diff passam; e a migração geral de RLS continua intocada.

## Fontes de referência

- [Módulo legado do Mural](https://github.com/gmpitangueiras-tech/bomobile/blob/main/js/modules/mural.js) — feed, filtros, categorias, CRUD, fotos, comentários, reações, leitura e notificação.
- [Hardening RLS/Storage v74 do legado](https://github.com/gmpitangueiras-tech/bomobile/blob/main/supabase/migrations/20261025162300_v74_rls_storage_hardening.sql) — policies do Mural, bucket privado, manager e RPC de notificação.
- [Roteador do Novo App](https://github.com/gmpitangueiras-tech/guarda-municipal-front-end-novo/blob/main/client/src/App.tsx) e [navegação “Mais”](https://github.com/gmpitangueiras-tech/guarda-municipal-front-end-novo/blob/main/client/src/components/DashboardBottomNav.tsx).
- [Upload de anexos do Novo App](https://github.com/gmpitangueiras-tech/guarda-municipal-front-end-novo/blob/main/client/src/components/occurrences/OccurrenceAttachments.tsx), [validação de anexos](https://github.com/gmpitangueiras-tech/guarda-municipal-front-end-novo/blob/main/client/src/lib/attachmentPolicy.ts) e [miniatura privada](https://github.com/gmpitangueiras-tech/guarda-municipal-front-end-novo/blob/main/client/src/components/PrivateRecordThumbnail.tsx).
