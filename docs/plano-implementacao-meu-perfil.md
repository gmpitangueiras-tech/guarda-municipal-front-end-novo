# Plano executável — evolução de “Meu perfil” no Novo App GM

## 1. Objetivo

Evoluir a área **Meu perfil** do Novo App GM para uma experiência consistente, acessível e segura, aproveitando os componentes e contratos já existentes. O trabalho é uma melhoria incremental: o perfil **já é aberto pelo menu Mais como uma folha/modal responsiva**; não criar uma segunda tela ou rota sem decisão explícita de produto.

Entregar uma área autenticada em que a pessoa possa consultar a própria identidade funcional, editar somente dados pessoais autorizados, entender quando alterações foram salvas ou aguardam confirmação e acessar o fluxo de recuperação de senha disponível.

## 2. Contexto que o agente deve confirmar antes de implementar

### Implementação existente no Novo App

- `client/src/components/DashboardBottomNav.tsx` inclui o item **Meu perfil** em Mais e renderiza uma folha com dados, formulário e feedback.
- A folha já mostra dados de perfil e permite editar `apelido`, `email` e `telefone`; aplica máscara/revelação e cópia dos contatos e encaminha atualizações para o estado global.
- `client/src/App.tsx` detém o perfil autenticado; `client/src/components/AuthenticatedAppShell.tsx` passa `onProfileUpdated` até a navegação. Ao salvar, a atualização do perfil deve continuar refletida no shell sem recarregar nem encerrar a sessão.
- `client/src/lib/auth.ts` define `PerfilFuncional` e contém `updateMyProfile(profileId, input)`. A função pode chamar `auth.updateUser({ email })` e depois atualizar `usuarios` por PostgREST. A sequência não é atômica; a confirmação do e-mail pode ficar pendente.
- `client/src/components/ProfileAvatar.tsx` já **exibe** `foto_url` com validação da origem/caminho e fallback. Isso não implica que o Novo App tenha upload habilitado.
- O menu atual também aponta para o fluxo de recuperação de senha. Isso não é o mesmo que trocar a senha dentro de uma sessão autenticada.

### Referência legada — somente leitura

`/home/ubuntu/work/bomobile/js/modules/perfil.js` é referência comportamental, não destino de edição. O BO Mobile **não pode ser alterado**.

O legado reúne identificação, apelido/contatos, avatar, estado de sessão, logout, alteração de senha e upload de foto. Há divergências a não copiar: matrícula parece editável para Supervisores na interface, mas não é enviada no payload do salvamento; o fluxo de troca de senha verifica a senha atual numa chamada de cliente separada de uma RPC que atualiza o hash; e a foto é armazenada em bucket público. O legado também usa um dado de último acesso que não está garantido pela resposta local de perfil. Não reproduzir nenhuma dessas expectativas sem um contrato atual confirmado.

## 3. Limites e regras obrigatórias

1. Não alterar arquivos do BO Mobile, políticas gerais de RLS, autenticação global, `service_role` do navegador, nem dados operacionais.
2. Não confiar em `profileId` enviado pelo frontend como autoridade. A autorização de alteração precisa ser self-only, derivada da sessão no servidor (`auth.uid()`/helper oficial) e restrita a perfil ativo.
3. Antes de manter ou ampliar gravações diretas em `usuarios`, confirmar no código/migrations e em homologação a policy efetiva de atualização própria e as colunas permitidas. Se não for comprovadamente segura, parar a gravação, documentar o risco e propor um contrato/RPC **estreito para Meu Perfil**. Não criar uma migration geral de RLS.
4. Não alterar matrícula, papel, status, vínculo de equipe, hash de senha ou dados de terceiros pela tela pessoal. Correções cadastrais privilegiadas pertencem a uma futura área administrativa auditada.
5. Não criar upload de avatar no MVP. O bucket legado `gm-avatars` é público, e o Novo App não tem contrato local de upload/policies comprovados para esse bucket. Não reutilizar policies do Mural/anexos como se autorizassem avatares.
6. Não copiar o fluxo legado de troca de senha. Não chamar sequência de RPCs do cliente que permita separar “verificar senha atual” de “alterar hash”. O MVP deve manter um link claro para recuperação de senha. Troca autenticada fica fora do escopo até existir desenho server-side seguro, validado para a autenticação atual.
7. Não mostrar nem inferir último login, duração de sessão ou outros campos que não existam no perfil atual retornado pelo servidor.
8. Não aplicar migration, criar commit, fazer push nem publicar sem autorização específica. Se o acesso seguro depender de uma migration, apenas documentar e aguardar autorização para aplicá-la.

## 4. Escopo funcional do MVP

### Manter e melhorar

- Acesso por **Mais → Meu perfil**, usando a folha existente. Não introduzir rota `#/perfil` salvo se houver decisão explícita para substituir o padrão de folha por uma página.
- Exibir nome completo, matrícula, nome de guerra/apelido, papel funcional e estado do perfil como informação de leitura. Não renderizar CPF, credenciais, hash, tokens ou dados privados que não sejam necessários.
- Preservar a foto atual somente como imagem de exibição, com fallback seguro de `ProfileAvatar`; manter a validação de URL e nunca expor caminhos internos ou transformar objeto privado em URL pública.
- Preservar máscara/revelação deliberada e cópia de e-mail/telefone, incluindo mensagens acessíveis de sucesso/falha.
- Permitir editar somente apelido e telefone, e apenas após a Fase 2 comprovar autorização self-only. E-mail permanece somente leitura e não é gravado ao salvar outros campos até uma decisão futura, após confirmar sincronismo com Supabase Auth e `usuarios`, confirmação e falhas parciais.
- Manter salvamento explícito; validação inline; botão desabilitado enquanto salva; impedir submissão duplicada; manter valores originais se falhar; exibir sucesso/erro recuperável; atualizar `profile` global via `onProfileUpdated` apenas com o retorno confirmado do servidor.
- Oferecer “Recuperar senha” usando a rota/fluxo existente, deixando claro que será enviado um link para o endereço cadastrado. Não rotular recuperação como troca imediata de senha.
- Preservar logout no ponto já existente do aplicativo; evitar duas ações concorrentes de logout. Se o menu Perfil contiver logout, reutilizar o handler centralizado, com confirmação já adotada pelo app.

### Fora do MVP

- Upload/remoção de avatar, troca autenticada de senha, alteração de matrícula/papel/status, administração de contas, histórico de acessos, gestão de sessões e campos de desempenho/auditoria.
- Edição de nome completo ou de qualquer campo que não esteja no contrato próprio já aprovado.

## 5. Fases de execução

### Fase 0 — auditoria local e contrato de perfil (somente leitura)

1. Revisar `DashboardBottomNav.tsx`, `AuthenticatedAppShell.tsx`, `App.tsx`, `ProfileAvatar.tsx`, `client/src/lib/auth.ts`, `supabase/README-auth.md` e migrations locais relevantes.
2. Registrar estado atual campo a campo: origem, exibição, edição, normalização, regra de validação, método de gravação e papel que pode alterar.
3. Confirmar se a folha já tem estados de carregamento/salvamento/erro, máscara de contato, Escape/clique fora, foco inicial/restauração e comportamento em celular. Não substituir comportamento estável sem motivo.
4. Mapear a sequência `auth.updateUser(email)` → atualização de `usuarios`: qual valor fica ativo enquanto aguarda confirmação e o que ocorre em falha parcial, reload ou nova sessão.
5. Confirmar efetivamente a policy e o grant de `UPDATE` da tabela `usuarios`. Ler migrations não basta para afirmar que o estado implantado é igual ao repositório.
6. Se não houver homologação ativa, limitar-se à inspeção local e marcar verificação da policy/fluxo como bloqueio de implantação. Nenhuma escrita no Supabase operacional.

**Saída:** tabela campo → origem → edição → autorização → comportamento pendente; decisão explícita sobre e-mail. Não alterar código ou banco nesta fase.

### Fase 1 — UX e contrato aprovado (concluída)

- [x] Manter a folha existente e definir as seções Identificação funcional, Contato e Segurança.
- [x] Separar dados somente leitura dos editáveis: apelido e telefone são previstos para edição; nome, matrícula, papel e situação não são editáveis.
- [x] Fixar e-mail somente leitura até comprovar confirmação, sincronismo Auth/tabela e tratamento de falhas parciais; não o incluir no payload de gravação de outros campos.
- [x] Definir máscara, mensagens, estados, responsividade e critérios de teclado/foco acessível.
- [x] Excluir upload de avatar e troca autenticada de senha do MVP; preservar avatar visual e recuperação por e-mail.

**Saída:** critérios visuais e de produto registrados antes de ampliar o formulário.

**Resultado da Fase 1 (2026-12-06):** baseline UX registrada em [`docs/ux-contrato-meu-perfil.md`](./ux-contrato-meu-perfil.md). A folha existente será mantida; apelido e telefone são os campos editáveis previstos, mas a gravação depende da verificação server-side da Fase 2; e-mail fica somente leitura até confirmação do sincronismo Auth/tabela; avatar permanece apenas para exibição; senha aponta para recuperação. Esta decisão aprova o contrato de UX, não autoriza nova gravação/backend, migration, nem aplicação de policy.

### Fase 2 — fronteira segura de dados (auditoria e integração local concluídas; backend pendente)

1. Validar no servidor que sessão e perfil estão ativos e que o usuário altera somente seu próprio perfil. A validação client-side é apenas usabilidade, nunca autorização.
2. Confirmar quais colunas são atualizáveis e quais já possuem policy self-only. Não ampliar grants gerais nem contornar RLS.
3. Se o contrato existente for seguro, reutilizar `updateMyProfile` e cobrir as respostas/falhas. Se não for, propor uma RPC estritamente delimitada, por exemplo `gm_update_my_profile`, derivando o usuário da sessão e aceitando somente os campos aprovados; a função não deve receber `profileId` como autoridade.
4. Normalizar e validar somente apelido e telefone de forma consistente em UI e servidor: trims, limites de comprimento, vazio/NULL e preservação da formatação legada do telefone. Não tornar um campo impossível de limpar se o produto aprovar a remoção.
5. Não chamar `auth.updateUser({email})` nem atualizar `usuarios.email` ao salvar o perfil no MVP. A reabertura da edição de e-mail exige decisão e contrato futuros que tratem confirmação e falhas parciais.
6. Retornar somente os campos de perfil necessários à interface. Nenhum segredo ou registro de outro usuário.
7. Mudança de backend/migration é proposta local com justificativa/testes; aguardar autorização própria antes de aplicar no projeto ativo.

**Saída:** operação de atualização comprovadamente self-only ou bloqueio documentado que impeça ativar edição insegura.

**Resultado da Fase 2 (2026-12-06):** catálogo ativo confirmou policy self-only para perfil ativo, mas grants efetivos `UPDATE` incluem também `email` e `nome_completo`; o helper anterior fazia Auth + PostgREST em sequência e selecionava colunas sem `SELECT`. O cliente local foi adaptado para chamar `gm_update_my_profile(p_apelido,p_telefone)` sem `profileId`, excluir e-mail do payload e falhar fechado se a RPC estiver ausente. A revisão do BO Mobile mostrou que seu fluxo de perfil ainda envia `nome_completo`, `apelido`, `email` e `telefone` num UPDATE PostgREST único. Por compatibilidade, a proposta local não revoga os grants atuais; logo, a RPC segura ainda não é o único caminho de escrita no banco. Remover grants exige uma decisão/etapa autorizada de compatibilidade do legado. A proposta SQL está em [`docs/proposta-migration-meu-perfil.sql`](./proposta-migration-meu-perfil.sql), com evidências em [`docs/analise-fronteira-segura-meu-perfil.md`](./analise-fronteira-segura-meu-perfil.md); não foi aplicada ao Supabase. O catálogo registra a migration local `20261206123000_gm_reports_aggregates.sql` como pendente, então não executar `db push` sem revisar o conjunto pendente. Até aplicação e homologação da RPC e decisão sobre essa limitação, não publicar o cliente nem considerar a edição funcional.

### Fase 3 — implementar/refinar a folha de Perfil

1. Manter o item do menu e o componente existente, extraindo subcomponentes somente se isso reduzir acoplamento/testabilidade; não duplicar identidade/profile state no componente local.
2. Organizar seções: “Identificação funcional”, “Contato” e “Segurança da conta”.
3. Tornar matrícula, papel, nome oficial e status inequivocamente somente leitura; não exibir controles habilitados que o salvamento não suporta.
4. Melhorar os estados: inicial, edição, alterações pendentes, salvando, sucesso, erro, offline e tentativa de fechar com alterações não salvas.
5. Usar `aria-labelledby`/`aria-describedby`, rótulos visíveis, `role=alert` para erro, `role=status` para sucesso, teclado, foco visível, foco inicial/retorno, fechar com Escape e clique externo sem perder alterações silenciosamente.
6. Verificar layouts em telas estreitas, teclado virtual, zoom, modo escuro/contraste do shell e rolagem da folha sem esconder botões.
7. Não implementar avatar ou troca autenticada de senha nesta fase. Manter avatar como exibição e o link de recuperação.

**Resultado da Fase 3 (2026-12-06):** a folha existente foi refinada sem criar rota nem duplicar o estado global. A visualização mantém identificação funcional somente para leitura e organiza contato/segurança; apelido e telefone são os únicos campos editáveis, e o e-mail continua mascarado/revelável/copiável, mas somente leitura. Foram adicionados feedbacks de conexão do aparelho, alterações pendentes, salvamento, sucesso/erro, validação inline e cópia; proteção contra envio duplicado e fechamento durante gravação; confirmação de descarte; retorno de foco ao acionador “Meu perfil”; trap de Tab/Shift+Tab, foco programático inicial, Escape e rolagem única com safe area/alvos de toque. Avatar segue somente visualização; recuperação de senha mantém o fluxo existente. Validação local: `npx tsc --noEmit` passou; `npm run build` passou (com aviso Vite de chunk JS acima de 500 kB); `npm run test:reports` passou 12/12 testes existentes, que cobrem relatórios e não a nova folha; `git diff --check` e verificação de whitespace passaram. Não foi feita homologação visual/manual em navegador nem adicionados testes específicos do perfil — isso permanece na Fase 4. A RPC `gm_update_my_profile` continua ausente no Supabase ativo; a gravação permanece falha-fechada e este cliente não deve ser publicado antes da aplicação/homologação e da decisão sobre a compatibilidade dos grants legados. Nenhuma alteração foi aplicada ao Supabase, ao BO Mobile ou à RLS geral.

**Estado após publicação e aplicação da RPC (2026-12-06):** por solicitação do usuário, o commit `b2f631f` foi publicado em `main`; o GitHub Pages executou build e deploy com sucesso (run [47660874742](https://github.com/gmpitangueiras-tech/guarda-municipal-front-end-novo/actions/runs/47660874742)). Depois, a migration pontual `gm_update_my_profile` foi aplicada ao projeto ativo e registrada como versão `20261206143425`; não foi usado `db push`, pois `20261206123000_gm_reports_aggregates.sql` segue pendente no histórico remoto. A função ficou `SECURITY DEFINER`, propriedade de `postgres`, com `search_path` vazio, identidade de `auth.uid()` e `EXECUTE` apenas para `authenticated`; os grants de UPDATE de `usuarios` foram preservados por compatibilidade com o BO Mobile. A fonte canônica foi adicionada localmente em `supabase/migrations/20261206143425_gm_update_my_profile.sql`, ainda sem commit/push. O bundle já publicado aponta para o mesmo projeto e chama a RPC. Não foi feita tentativa de salvar em conta real nem teste autenticado ponta a ponta; validação com conta de teste e acessibilidade visual continuam na Fase 4. Este status atualiza as notas anteriores que diziam que a RPC estava ausente; nenhuma migration geral de RLS foi aplicada.

### Fase 4 — testes e revisão

#### Automatizados locais

- Testes puros para normalização e validação de apelido, telefone e campos vazios segundo o contrato aprovado; confirmar que e-mail não é editável.
- Testes do fluxo da folha com update mockado: sucesso atualiza perfil global; erro preserva valores; clique duplo não dispara chamadas duplicadas; fechamento/cancelamento lida com mudanças não salvas; payload omite e-mail e demais campos de identificação.
- Testar que matrícula, nome oficial, papel e status não são enviados no payload de atualização.
- Testar `updateMyProfile`/adaptador sem Supabase real, incluindo rejeição e códigos de erro esperados, sem chamada de alteração de e-mail.
- Executar `npx tsc --noEmit`, `npm run build`, comando de testes apropriado e `git diff --check`. Não adicionar framework/dependência sem justificar.

#### Integração em homologação (obrigatória antes de produção)

Usar contas de teste, nunca dados reais operacionais, para Guarda, Supervisor, Administrador e perfil inativo. Confirmar:

- cada conta só lê/edita os próprios campos permitidos;
- tentativa de enviar ID de outra pessoa, matrícula, papel ou status é recusada pelo servidor;
- usuário inativo e sem sessão não alteram nada;
- confirmação de e-mail e falhas entre Auth e tabela têm comportamento consistente;
- mudança no perfil atualiza shell/avatar sem logout indevido;
- foto existente/fallback é exibida sem URL indevida;
- acessibilidade por teclado/leitor de tela e responsividade.

Se homologação não estiver ativa, não substituir por chamadas ao Supabase operacional. Registrar integração como pendente.

### Fase 5 — entrega

1. Revisar diff: apenas Novo App, testes e documentação estritamente necessários; nenhuma alteração ao BO Mobile, RLS geral, dados operacionais, service-role ou secrets.
2. Atualizar `TODO.md` com itens feitos e pendências verdadeiras.
3. Entregar contrato, decisões sobre e-mail, campos editáveis/read-only, arquivos alterados, testes, resultado e bloqueios de homologação.
4. Não aplicar migration, fazer commit/push nem publicar sem pedido específico.

## 6. Critérios de aceite

- “Meu perfil” continua acessível pelo menu Mais; não existe tela duplicada nem perda da sessão.
- Nome, matrícula, papel e status são apresentados como somente leitura; somente campos aprovados são enviados para atualização.
- O servidor deriva a identidade da sessão e permite atualização apenas do perfil próprio/ativo; o frontend não é a barreira de autorização.
- E-mail não é declarado salvo/verificado antes da confirmação; falhas não deixam estado UI/servidor enganoso.
- Apelido/telefone mantêm validação e feedback; resposta confirmada atualiza o estado global do app.
- A folha funciona por teclado e em mobile/desktop, com estados de loading, saving, erro, sucesso e edição não salva.
- Não há upload público de foto nem alteração direta de senha neste MVP; recuperação é rotulada corretamente.
- Testes locais passam; testes JWT/homologação ficam explicitamente pendentes quando não disponíveis.
- BO Mobile e migração geral de RLS permanecem intocados.

## 7. Matriz inicial de decisões

| Campo/ação | Estado atual observado | Diretriz do plano |
|---|---|---|
| Nome completo | Exibição/identidade | Somente leitura no MVP |
| Matrícula | Deve ser exibida; fluxo legado tenta editar, mas salvamento não a inclui | Somente leitura; correção futura é administrativa e auditada |
| Apelido | Editável no Novo App e legado | Manter editável após confirmar autorização self-only |
| E-mail | Editável; Auth e `usuarios` podem atualizar em sequência | Somente leitura no MVP; omitir do payload. Reconsiderar só em decisão futura após validar sincronismo e confirmação |
| Telefone | Editável no Novo App e legado | Manter editável após confirmar autorização self-only |
| Papel/status/equipe | Dados de autorização | Nunca editar pela tela pessoal |
| Avatar | Exibição já implementada; upload legado usa bucket público | Só exibir o avatar validado/fallback; upload fora do MVP |
| Senha | Perfil oferece recuperação, não troca autenticada própria | Manter recuperação; não copiar RPC insegura do legado |
| Último acesso/duração de sessão | Não garantidos no contrato atual | Não exibir até existir fonte confiável aprovada |

## 8. Arquivos de referência para o agente

- Novo App: `client/src/components/DashboardBottomNav.tsx`, `client/src/components/AuthenticatedAppShell.tsx`, `client/src/App.tsx`, `client/src/lib/auth.ts`, `client/src/components/ProfileAvatar.tsx`, `client/src/index.css`, `client/src/lib/supabase.ts`.
- Contratos de autenticação: `supabase/README-auth.md`, `client/src/pages/ResetRequest.tsx`, `client/src/pages/ResetPassword.tsx` e migrations locais relacionadas.
- Referência de comportamento, somente leitura: `/home/ubuntu/work/bomobile/js/modules/perfil.js` e `bomobile/js/auth.js`.
