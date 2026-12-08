# Governança Administrativa — Fase 3

## Escopo entregue

A tela de Gestão de usuários foi ampliada para cobrir a frente de Pessoas, acessos e ações administrativas, preservando a autorização server-side e o endpoint existente `admin-users`.

Entregas:

- proteção para Administrador ativo na rota direta e na interface;
- busca, filtros por perfil/status, paginação e detalhe mínimo preservados;
- formulário de criação de usuário com validação nativa, limites de campo e seleção de perfil inicial;
- edição dos campos funcionais já autorizados (`nome_completo`, `apelido`, `matricula` e telefone);
- controle de concorrência por `atualizado_em` mantido na edição;
- ativação/desativação com confirmação explícita;
- reenvio de convite de primeiro acesso com confirmação;
- solicitação de redefinição de acesso com confirmação;
- bloqueio contra duplo clique durante qualquer mutação;
- atualização da listagem após mutações confirmadas;
- mensagens de conflito, indisponibilidade, sessão e validação sem expor payloads internos;
- nenhuma senha, hash, token ou credencial exibida, armazenada ou incluída na URL;
- nota visível sobre a dependência da whitelist e da auditoria server-side.

## Decisões e limites

A implementação reutiliza os adaptadores tipados de `adminGovernance.ts` para as ações administrativas adicionais, sem chamar Supabase diretamente a partir dos componentes.

A Edge Function `supabase/functions/admin-users/index.ts` contém implementações server-side para criação, alteração de status, convite e redefinição, mas a whitelist atual continua limitada a:

```text
list_users
get_user
update_user
```

Por isso, a interface foi preparada e os controles estão protegidos, mas as ações adicionais permanecem bloqueadas pelo backend atual e retornam o estado seguro de operação não habilitada. Nenhuma alteração foi feita em `ENABLED_ACTIONS`, migration, RLS ou Edge Function.

Também foi preservada a divergência funcional existente: o endpoint atual solicita redefinição por e-mail e não entrega senha temporária ao navegador. Não foi implementada geração ou exibição de senha no cliente.

## Validação

Executados com sucesso:

```text
npx tsc --noEmit
git diff --check
npm run build
```

O build pode apresentar os avisos já existentes do projeto sobre imports dinâmicos e chunks grandes, sem erro de compilação.

## Fora do escopo

Não foram executados commit, push, deploy, aplicação de migration, alteração da whitelist `ENABLED_ACTIONS` ou alteração de dados remotos.
