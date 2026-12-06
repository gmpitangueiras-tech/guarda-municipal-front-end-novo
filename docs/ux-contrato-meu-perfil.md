# Meu Perfil — contrato UX da Fase 1

**Estado:** baseline UX aprovado na Fase 1 e preservado como especificação de produto. Naquele momento, a interface ainda não havia sido alterada; na Fase 2, o cliente local foi ajustado para e-mail somente leitura e payload limitado a apelido/telefone pela RPC, cuja habilitação continua pendente no backend. Isso não torna a RPC exclusiva no banco enquanto os grants diretos necessários ao BO Mobile permanecerem.

## 1. Decisão estrutural

- “Meu perfil” permanece acessível por **Mais → Meu perfil** como folha/modal responsiva existente. Não criar rota `#/perfil` nem duplicar a experiência.
- Manter o shell autenticado, o perfil global do `App` como fonte de estado e o callback `onProfileUpdated` após resposta confirmada.
- A folha é somente para a conta autenticada atual. O estado offline do dispositivo não é presença da conta nem confirmação de disponibilidade do servidor; rotular como **Conexão deste aparelho: online/offline**.

## 2. Contrato de campos

| Campo | Exibição | Edição definida para o MVP | Regras UX/contrato |
|---|---|---|---|
| Nome completo | Identificação funcional | Não | Read-only; não enviar no payload pessoal. |
| Matrícula | Identificação funcional | Não | Read-only para todos os perfis; correção deve ser administrativa/auditada, nunca uma edição comum do próprio perfil. |
| Perfil/papel | Identificação funcional | Não | Read-only; não oferecer seletor nem inferir autorização na interface. |
| Situação do perfil | Identificação funcional | Não | Read-only; conta inativa não deve conseguir alterar dados no servidor. |
| Nome de guerra/apelido | Resumo e formulário | Sim, condicionado à Fase 2 | Opcional; aparar espaços; vazio remove como `NULL`; se preenchido, mínimo de 2 e máximo de 80 caracteres, conforme validação atual. Não adicionar/remover prefixo “GM” automaticamente. |
| E-mail | Contato, mascarado por padrão | **Somente leitura no MVP** | Permitir revelar/copiar com ação explícita. Informar “Para alterar o e-mail, procure a administração enquanto a confirmação da alteração não estiver homologada.” Não incluir e-mail no payload de edição nem atualizar `usuarios.email` ao salvar outros campos. Só reabrir edição após validar sincronismo Supabase Auth ↔ `usuarios`, confirmação e falhas parciais. |
| Telefone | Contato, mascarado por padrão | Sim, condicionado à Fase 2 | Opcional; vazio remove como `NULL`; aparar espaços; máximo de 30 caracteres; usar `type=tel`, `inputMode=tel` e `autocomplete=tel`. Preservar formatação legada; não rejeitar quantidade de dígitos nem reformatar até auditar os dados existentes. |
| Foto/avatar | Resumo e shell | Não no MVP | Apenas exibir a foto já existente por `ProfileAvatar` e fallback; não oferecer upload, remoção nem URL pública nova. |
| Senha | Segurança da conta | Sem troca direta | Manter ação **Recuperar senha** que encaminha ao fluxo existente `#/redefinir`. Explicar que as instruções são enviadas para o contato cadastrado; não prometer alteração imediata na folha. |
| Último acesso/sessão | Não exibir | Não | Não disponível de forma garantida no contrato atual; não inventar dado nem inferir duração. |

**Autorização permanece bloqueadora:** apelido/telefone são campos UX permitidos, não autorização para o cliente gravar. A Fase 2 precisa comprovar atualização própria, perfil ativo e colunas permitidas no servidor. Se isso não for comprovado, não habilitar gravação; propor contrato/RPC mínimo e aguardar autorização para aplicação.

## 3. Organização e fluxo da folha

### Visualização

1. Cabeçalho “Meu perfil” com foto atual/fallback, nome de guerra ou nome completo, papel e matrícula; mostrar conexão do aparelho com rótulo inequívoco.
2. Seção **Identificação funcional**, com nome completo, matrícula, perfil e situação, todos somente leitura. Nome de guerra aparece no cabeçalho/resumo e é editado no formulário de dados pessoais.
3. Seção **Contato**, com e-mail e telefone mascarados. Ações individuais “Revelar/Ocultar” e “Copiar”; sucesso e falha de cópia anunciados sem depender apenas de ícone/cor.
4. Seção **Segurança da conta**, com link “Recuperar senha” e descrição do fluxo por e-mail.
5. Ação de logout no rodapé, reutilizando `onSignOut` centralizado já existente; sem segundo fluxo de logout.

### Edição

1. Ação “Editar dados” abre apenas apelido e telefone. E-mail aparece como não editável com motivo/alternativa curta; nome completo, matrícula, perfil e situação nunca entram no formulário.
2. Ações “Cancelar” e “Salvar alterações”. O payload de edição contém somente apelido e telefone aprovados — nunca e-mail ou campos de identificação. Campos vazios seguem a regra definida para `NULL`.
3. Durante salvamento, impedir submissões duplicadas, manter valores na tela e impedir fechamento acidental. Não usar estado otimista como prova de gravação.
4. No sucesso, atualizar o estado global com o objeto retornado/confirmado pelo servidor e anunciar “Perfil atualizado com sucesso.”
5. No erro, manter os valores digitados, explicar como tentar novamente e não revelar mensagem interna, stack trace ou detalhe do banco.
6. Offline: permitir leitura; informar que a edição não pode ser salva sem conexão e desabilitar apenas a ação de salvar enquanto offline.
7. Se os dados foram alterados e a pessoa tentar fechar por botão de fechar/voltar, Escape ou clique fora, oferecer confirmação para descartar. O botão explícito “Cancelar edição” descarta o rascunho e retorna à visualização sem uma segunda confirmação.

## 4. Acessibilidade e responsividade

- Preservar a apresentação como diálogo acessível: `role="dialog"`, `aria-modal="true"` e título ligado por `aria-labelledby`.
- Ao abrir, colocar o foco no título/primeira ação segura; manter foco dentro do diálogo; ao fechar, retornar o foco ao botão “Meu perfil” que o abriu.
- Suportar teclado: Tab/Shift+Tab, Enter/Espaço nas ações, Escape com confirmação se houver alterações não salvas e ordem de foco previsível.
- Controles têm rótulos visíveis, nome acessível e estado/finalidade; sucesso com `role="status"`, erro com `role="alert"`; contrastes não dependem só de cor.
- Em telas estreitas, teclado virtual ou zoom, manter conteúdo rolável sem esconder ações primárias/secundárias; não bloquear o fechamento atrás de área inacessível.
- Preservar o padrão visual do shell institucional e verificar celular e desktop na Fase 3/4.

## 5. Estados de interface a implementar/refinar depois da Fase 2

- Visualização carregada; foto indisponível/fallback; contato ausente.
- Modo de edição limpo e alterado; salvando; sucesso; erro recuperável.
- Apelido inválido; telefone acima do limite; formulário sem alterações.
- Sem conexão: visualização continua disponível em memória, gravação indisponível.
- Confirmação de descarte ao fechar com alterações.
- Recuperação de senha aberta/rota iniciada; erro ou sucesso tratado pelo próprio fluxo de recuperação.

## 6. Decisões explicitamente adiadas

- Editar e-mail: suspenso até contrato de confirmação e sincronismo Auth/tabela ser comprovado, evitando atualizar uma fonte e falhar na outra.
- Upload/remoção de avatar: fora do MVP porque o legado usa bucket público e o Novo App não tem contrato/policy local comprovados para o bucket. Uma eventual fase futura deve definir exposição, tipo/tamanho, autorização e limpeza de objetos antigos antes da UI.
- Troca autenticada de senha: fora do MVP. O legado valida senha atual na interface antes de uma RPC separada que atualiza credencial. Não copiar essa sequência; qualquer projeto futuro exige operação server-side segura e consistente com Auth + hash funcional.
- Matrícula, nome oficial, papel, situação, equipe, gestão de usuários, último login e histórico de acessos: não são controles de perfil pessoal.

## 7. Critérios de aceite da Fase 1

- Está formalizado que a entrega amplia a folha existente, sem nova rota nem tela duplicada.
- Campos read-only e campos editáveis estão definidos; e-mail ficou somente leitura até comprovação de confirmação/sincronismo.
- Apelido e telefone têm limites, nulidade e comportamento UX descritos, sujeitos à autorização server-side da Fase 2.
- Avatar é somente leitura; senha usa apenas recuperação; logout reutiliza o handler atual.
- Estados de erro/sucesso/offline/alterações não salvas, acessibilidade e responsividade têm critérios testáveis para a implementação.
- Nenhuma migration, gravação no Supabase, mudança na RLS geral ou edição do BO Mobile faz parte desta fase.

## Referências de implementação local

- Folha e navegação: `client/src/components/DashboardBottomNav.tsx` (estado, `updateMyProfile`, campos, diálogo, senha e logout).
- Estado global e shell: `client/src/App.tsx`, `client/src/components/AuthenticatedAppShell.tsx`.
- Perfil e atualização atual: `client/src/lib/auth.ts` (`PerfilFuncional`, `updateMyProfile`).
- Foto: `client/src/components/ProfileAvatar.tsx`.
- Recuperação: `client/src/pages/ResetRequest.tsx`, `client/src/pages/ResetPassword.tsx`, `supabase/README-auth.md`.
- Legado é referência somente leitura: `/home/ubuntu/work/bomobile/js/modules/perfil.js`.


## Atualização de estado do backend (2026-12-06)

A RPC `gm_update_my_profile(p_apelido,p_telefone)` foi aplicada ao projeto Supabase ativo como migration `20261206143425_gm_update_my_profile`. A gravação de apelido/telefone está habilitada para sessão `authenticated` e perfil ativo; matrícula, nome oficial, papel, status, e-mail, avatar e senha continuam fora do payload. Os grants legados permanecem por compatibilidade com o BO Mobile. A confirmação ponta a ponta de uma gravação deve ser feita na Fase 4 com conta de teste, nunca usando dados operacionais reais; o estado offline ainda bloqueia o botão Salvar.
