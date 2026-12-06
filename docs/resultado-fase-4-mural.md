# Resultado — Fase 4: componentes e integração do Mural

## Implementado

- `client/src/pages/Mural.tsx` integra o feed paginado e ordenado pela camada existente, filtros, atualização, comentários, reações, publicação, edição e exclusão. Paginação mantém os filtros aplicados; falhas de atualização mantêm a lista anterior; tokens de requisição descartam respostas obsoletas.
- `client/src/components/mural/MuralFilters.tsx` oferece busca, categoria e intervalo de datas com validação no serviço e estados de interação.
- `client/src/components/mural/MuralCard.tsx` apresenta o aviso completo, autor, data, prioridade, localização/tag, anexos privados, reações e comentários. Editar/excluir só são exibidos para os perfis gestores reconhecidos na UI; a autorização efetiva continua nas policies ativas do Supabase.
- `client/src/components/mural/MuralComposer.tsx` permite criar e editar avisos. O envio é bloqueado enquanto uma submissão está em curso. Depois de um INSERT confirmado, a tela não tenta criar outro aviso em caso de falha de upload: mantém o aviso e os arquivos pendentes no composer e permite reenviar somente o que faltou. Na edição, título, conteúdo, categoria, prioridade, localização e tag podem ser atualizados, mas imagens existentes são preservadas e não podem ser adicionadas/removidas por esse formulário.
- `client/src/components/mural/MuralComments.tsx` carrega comentários sob demanda e paginados, permite publicar comentários e oferece retry separado para falha da primeira página ou de páginas adicionais.
- `client/src/components/mural/MuralImageAttachments.tsx`, `MuralMediaGallery.tsx` e `PrivateMuralImage.tsx` conectam seleção/retentativa a imagens privadas, preservando o limite de seis, a redução/validação de até 1 MiB e a exibição autenticada da Fase 3.
- `client/src/App.tsx`, `client/src/components/AuthenticatedAppShell.tsx` e `client/src/components/DashboardBottomNav.tsx` mantêm uma contagem própria de avisos não lidos e a exibem no item “Mural de avisos” do menu “Mais”. O estado permanece separado de `unreadNotificationCount` e do badge/sino de notificações gerais. Após consulta válida do feed, a página marca a leitura e atualiza o badge; respostas obsoletas não chegam à etapa de atualização de leitura/badge.
- `client/src/index.css` recebeu estilos responsivos para filtros, feed, cartão, edição, composer, comentários, estados, badge e foco visível.
- `client/src/lib/mural.ts` agora traduz o código de FK `23503` em mensagem orientando preservar relações e solicitar revisão, sem tentar apagar reações ou alterar constraints/policies.

## Exclusão e integridade referencial

A confirmação de exclusão informa que comentários e marcadores de leitura vinculados podem ser removidos em cascata, que a FK de reações pode bloquear a exclusão e que imagens privadas no Storage não são apagadas automaticamente. Se o banco responder `23503`, a operação apresenta mensagem específica; nenhuma limpeza adicional é tentada e nenhuma constraint é modificada.

O comportamento de exclusão foi implementado com base nas relações confirmadas na inspeção read-only do projeto Supabase ativo. Não foram executadas exclusões, inserts, updates, uploads, comentários ou reações no banco/Storage.

## Verificações executadas

- `npx tsc --noEmit` — passou.
- `npm run build` — passou. Vite emitiu apenas o aviso já conhecido de chunk JavaScript acima de 500 kB.
- `git diff --check` — passou.
- `git -C /home/ubuntu/work/bomobile status --short` — vazio; o repositório de referência não foi alterado.

## Pendente para homologação

Não há projeto de homologação disponível: o projeto anteriormente identificado como `homologacao` estava inativo e não foi ativado. O próximo passo deve ser um teste com contas e dados dedicados em um ambiente aprovado, não no Supabase operacional. Validar:

1. Guarda ativo consegue consultar, filtrar, abrir anexos, comentar e reagir, mas não publicar, editar ou excluir; perfis gestores podem operar e chamadas diretas sem permissão são recusadas pelas policies.
2. Perfil inativo/sem sessão não consegue consultar ou gravar.
3. Categoria, busca, período, paginação, lista vazia e recuperação de falha de rede, preservando os dados carregados.
4. Alternância de reações, comentários válidos/inválidos e conteúdo HTML exibido como texto.
5. Upload de imagens até seis, limite de 1 MiB, MIME, retentativa após falha sem duplicar aviso, objetos privados e revogação de URLs temporárias.
6. Edição de conteúdo/metadados preserva anexos existentes; a interface não executa exclusão de objetos.
7. Exclusão autorizada, bloqueio por FK com reações e cascatas efetivas conforme o contrato ativo.
8. Emissão de notificação uma vez após publicação confirmada e destino `#/mural`.

## Limites

A edição de metadados está coberta, mas a alteração da coleção de imagens durante a edição permanece deliberadamente indisponível, evitando remoção/desvinculação de objetos sem um fluxo de propriedade e confirmação testado. Nenhuma mudança geral de RLS, mudança no BO Mobile, commit, push ou publicação foi realizada.