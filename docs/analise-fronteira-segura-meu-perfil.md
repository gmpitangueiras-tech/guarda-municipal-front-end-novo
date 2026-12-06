# Meu Perfil — auditoria da fronteira segura (Fase 2)

**Data da verificação:** 2026-12-06. **Escopo:** metadados do catálogo do projeto ativo `wswezvcxfljzcttpqkch`; nenhuma linha de `usuarios` foi lida e nenhuma alteração foi aplicada.

## Conclusão executiva

A policy efetiva de `UPDATE` limita a linha ao perfil da sessão ativa e exige que o perfil continue ativo. Isso é uma boa base de isolamento por linha, mas **não torna o fluxo anterior seguro nem compatível com o contrato UX**: a role `authenticated` tem privilégios de atualização de coluna em `apelido`, `telefone`, **`email` e `nome_completo`**. Os dois últimos campos devem ser somente leitura. O helper anterior tentava alterar Auth/e-mail e depois `usuarios`, em passos não atômicos, e pedia no retorno colunas para as quais `authenticated` não tem `SELECT`.

**Decisão da Fase 2:** não habilitar nem publicar o cliente. O helper local envia somente apelido/telefone para `gm_update_my_profile(p_apelido, p_telefone)` e não aceita `profileId` nem e-mail; o formulário também apresenta e-mail como somente leitura. A inspeção do BO Mobile revelou que seu salvamento próprio ainda envia `nome_completo`, `apelido`, `email` e `telefone` em um único UPDATE PostgREST (`js/auth.js`, `atualizarUsuario`); revogar UPDATE de qualquer uma dessas colunas quebraria esse fluxo. Assim, a proposta local cria a RPC e preserva os grants atuais, sem afirmar que ela é o único caminho de escrita. A RPC não está aplicada; o Novo App falha fechado com mensagem explícita e não grava. A retirada dos grants exige resolver a compatibilidade do legado em etapa autorizada.

## Evidências observadas no projeto ativo

- `public.usuarios`: RLS habilitada e `FORCE ROW LEVEL SECURITY` habilitado.
- Policy de atualização `usuarios_self_profile_update`, para `authenticated`:
  - `USING`: `gm_is_active_profile()` e `id = gm_current_profile_id()`.
  - `WITH CHECK`: mesmas condições e `status = 'ativo'`.
- `gm_current_profile_id()` é `SECURITY DEFINER`, deriva o id por `auth.uid()` e considera `ativo`/`primeiro_acesso`; `gm_is_active_profile()` é `SECURITY DEFINER` e só retorna true para perfil `ativo`. Ambas podem ser executadas por `authenticated` e usam search path fechado.
- Existe índice único parcial em `usuarios(auth_user_id)` para valores não nulos. Isso permite mapear inequivocamente a sessão a um perfil.
- Privilégios efetivos `UPDATE` por coluna para `authenticated`: somente `apelido`, `telefone`, `email` e `nome_completo`. Não há `UPDATE` efetivo para `perfil`, `status`, `matricula`, `cpf`, `senha_hash`, `auth_user_id`, `foto_url` ou outros campos de controle.
- Privilégios `SELECT` são restritos por coluna. Há permissão para ler campos de identidade/resumo como id, nome, matrícula, papel, situação, foto e apelido, mas não para `email`, `telefone`, `primeiro_acesso` ou `senha_personalizada`. O helper anterior selecionava estes campos, além de outros, após o `UPDATE`; portanto, seu `.select(...).single()` não está compatível com os grants observados e poderia falhar mesmo depois da atualização.
- `gm_my_profile()` existe como `SECURITY DEFINER`; retorna os campos do perfil ligado a `auth.uid()` somente quando `status` é `ativo` ou `primeiro_acesso`. A auditoria não inspecionou dados de usuário.
- A role proprietária `postgres` tem `BYPASSRLS`; portanto, a RPC proposta usa `SECURITY DEFINER` e precisa validar identidade, atividade, exclusão lógica e colunas explicitamente em seu corpo. A proposta não altera as policies gerais.
- O catálogo ativo não contém `gm_update_my_profile`. O repositório também não versiona as policies/grants efetivos de `usuarios`; a definição ativa foi inspecionada diretamente, somente leitura.

## Riscos no fluxo atual

1. Embora a policy bloqueie outra linha e contas inativas, os grants observados permitem que um cliente autenticado altere no próprio perfil `nome_completo` e `email`, fora dos campos aprovados. Isso contraria o contrato do Novo App, mas não permite alterar a linha de outra pessoa.
2. A implementação anterior chamava `auth.updateUser({email})` antes de gravar `usuarios.email`; uma falha posterior podia deixar Auth e o cadastro funcional divergentes. O helper local deixou de chamar `auth.updateUser` neste fluxo.
3. A implementação anterior enviava `apelido`, `email` e `telefone` e filtrava por `profileId` do cliente. A policy bloqueia outra linha, mas a atualização local agora não recebe nem envia esse identificador.
4. O retorno anterior selecionava campos sem privilégio `SELECT` efetivo para `authenticated`; a RPC proposta retorna JSON allowlistado como `SECURITY DEFINER`.
5. O projeto ativo não contém a migration local `20261206123000_gm_reports_aggregates.sql` na lista de migrations registrada. Logo, aplicar uma migration nova pelo fluxo de CLI pode também tentar aplicar uma migration anterior pendente. **Não executar `db push` sem revisar essa divergência e autorizar o conjunto exato.**

## Proposta de fronteira

1. **Não revogar os grants agora.** O BO Mobile comprovadamente depende de um UPDATE direto com as quatro colunas no mesmo payload; revogar qualquer uma quebra o salvamento para perfis não administradores. A proposta local preserva esse comportamento. Uma revogação futura requer migração/compatibilidade autorizada do legado; sem ela, a RPC não é a fronteira exclusiva do banco.
2. Criar `gm_update_my_profile(text,text)` sem argumento de `profileId`; exigir `auth.uid()`, localizar e bloquear a linha única ligada à sessão, exigir `status='ativo'` e `deleted_at IS NULL`, aparar e validar apelido (vazio → `NULL`, 2–80 caracteres quando preenchido) e telefone (vazio → `NULL`, até 30 caracteres, preservando formatação), atualizar só essas duas colunas e retornar apenas os campos necessários ao perfil do chamador.
3. Fechar `search_path`, revogar `EXECUTE` de `PUBLIC`, `anon` e `service_role`, conceder execução somente a `authenticated` e comentar o contrato.
4. O helper local e o campo de e-mail já foram adaptados para RPC/readonly, mas o projeto ativo ainda não tem a função. Até a função ser revisada, aplicada e testada em homologação, o salvamento do Novo App falha fechado; não publicar o cliente. Mesmo depois disso, os grants diretos atuais permanecem por compatibilidade e devem ser descritos como uma limitação de segurança global.

## Validações pendentes para homologação

- Sem sessão e role `anon`: RPC negada.
- Perfil ativo próprio: apelido e telefone atualizam; vazio salva como `NULL`; resposta contém somente os campos allowlistados do próprio perfil.
- Perfil inativo, excluído (`deleted_at`), id de terceiro adulterado no cliente ou ausência do perfil de `auth.uid()`: sem gravação.
- Apelido preenchido abaixo de 2 ou acima de 80 caracteres e telefone acima de 30 caracteres: rejeição server-side.
- Como os grants serão preservados por compatibilidade, chamada PostgREST direta ainda pode atualizar campos permitidos por grant no próprio perfil; documentar essa limitação e não alegar exclusividade da RPC. Alterar papel, matrícula, situação ou credenciais segue proibido pelos grants/policy observados.
- Atualização concorrente com desativação/exclusão não pode gravar depois que o perfil perde elegibilidade.
- O fluxo do cliente passa pelo RPC e atualiza o estado global somente com a resposta confirmada.

## Limites da execução

- Apenas metadados do catálogo foram consultados; nenhum dado pessoal foi lido.
- Nenhuma policy/RLS, grant, RPC ou migration foi alterada no projeto ativo.
- No código do Novo App foram alterados localmente o helper de atualização (RPC fail-closed, sem `profileId`/e-mail e com validação/erro de rede) e o formulário (e-mail read-only, limite de telefone e payload apenas de apelido/telefone); a proposta SQL e esta análise/plano/contrato permanecem em documentação local. O redesenho completo de layout/acessibilidade continua na Fase 3.
- A migração geral de RLS, o BO Mobile e outros dados operacionais permaneceram intocados.


## Atualização após aplicação (2026-12-06)

- A migration pontual `gm_update_my_profile` foi aplicada ao projeto ativo via Supabase MCP e registrada como versão `20261206143425`. A função não foi exercitada com dados de uma conta real.
- Verificação de catálogo: assinatura `p_apelido text, p_telefone text`; `SECURITY DEFINER`, owner `postgres`, `search_path` vazio; `auth.uid()` presente; execução efetiva permitida a `authenticated` e negada a `anon` e `service_role`.
- O SQL emite `NOTIFY pgrst, 'reload schema'` após criar a RPC. Os grants diretos de UPDATE em `usuarios`, as policies/RLS e o BO Mobile não foram alterados.
- Smoke test anônimo pela API PostgREST retornou HTTP `401` / SQLSTATE `42501`, `permission denied for function gm_update_my_profile`; isso confirma que a rota reconhece a função e bloqueia `anon`. A chamada não acessou nem alterou perfil.
- O front-end publicado já chama a função e o `VITE_SUPABASE_URL` configurado aponta para o projeto ativo. A operação deve ser validada por usuário autenticado de teste; nenhuma linha pessoal foi lida ou usada para smoke test.
- A migration local `20261206123000_gm_reports_aggregates.sql` ainda não aparece no histórico remoto. Por isso não foi executado `db push`; a migration canônica desta função está em `supabase/migrations/20261206143425_gm_update_my_profile.sql` e, por ora, permanece apenas no workspace local.
- A preservação dos grants legados continua uma limitação: a RPC é o caminho usado pelo Novo App, mas não é a única via direta de escrita compatível no banco.
