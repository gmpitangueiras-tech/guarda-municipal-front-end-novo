# Gestão de Usuários — Fase 4

## Serviço frontend e estados confiáveis

A Fase 4 reforça a integração do novo frontend com a Edge Function `admin-users` sem alterar o BO Mobile legado e sem usar service-role no navegador.

### Serviço `client/src/lib/adminUsers.ts`

- Usa somente a sessão Supabase atual e a chave pública.
- Renova a sessão uma única vez quando a função retorna `401`.
- Não repete automaticamente operações administrativas.
- Impõe timeout de 15 segundos para não deixar a tela presa em carregamento indefinido.
- Permite cancelamento por `AbortSignal`.
- Classifica erros em autenticação, autorização, indisponibilidade, rede, validação e registro inexistente.
- Identifica a função ainda não publicada no ambiente remoto quando a listagem retorna `404`.
- Marca erros recuperáveis para que a interface ofereça nova tentativa explícita.
- Preserva mensagens genéricas e não registra tokens, payloads sensíveis ou dados pessoais no console.

### Tela `AdminUsers`

- Mantém a última lista válida visível enquanto uma atualização é processada.
- Não troca uma lista válida por estado vazio durante falhas de refresh.
- Ignora respostas fora de ordem quando o Administrador altera busca, filtros ou paginação rapidamente.
- Ignora respostas de requisições antigas de detalhe.
- Diferencia carregamento inicial, atualização, erro recuperável, serviço indisponível e resultado vazio.
- Mantém o acesso negado visível para perfil não administrador, mesmo em acesso direto à rota.
- Continua exibindo somente o detalhe mínimo mascarado.

### Limites

A Fase 4 não publica a Edge Function, não aplica a migration de idempotência e não executa mutações de usuários. Enquanto o backend remoto não estiver publicado, a interface informa que o serviço ainda não está disponível, em vez de apresentar a situação como uma lista vazia.
