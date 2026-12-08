# Governança Administrativa — Fase 2

## Escopo entregue

A Fase 2 conectou a tela `AdminGovernance` ao frontend autenticado, sem alterar o BO Mobile legado, migrations, Edge Functions ou dados remotos.

Foram entregues:

- rota protegida `#/governanca` no roteamento por hash;
- carregamento lazy de `AdminGovernance`;
- fallback de carregamento específico: “Preparando governança”;
- integração com o `AuthenticatedAppShell`;
- novo estado `governanca` no `ActivePage` do shell e do menu inferior;
- link administrativo na folha “Mais”, visível somente para perfil Administrador;
- preservação do link separado `#/usuarios` para Gestão de usuários;
- CSS isolado e responsivo em `client/src/pages/AdminGovernance.css`;
- estados visuais de carregamento, erro e indisponibilidade para cada bloco da visão geral;
- carregamento independente de resumo, saúde operacional e métricas de segurança, conforme os contratos da Fase 1;
- nenhum uso automático de fixtures em produção.

## Segurança e autorização

A tela continua protegida por perfil administrativo no próprio componente. O menu não expõe a Governança a perfis não administradores. A integração não amplia a whitelist `ENABLED_ACTIONS` nem pressupõe que o endpoint `admin-governance` já esteja disponível no backend.

Quando o endpoint ainda não existir ou estiver indisponível, a interface apresenta o estado correspondente em vez de preencher a tela com dados sintéticos.

## Validação

Executados com sucesso:

```text
npx tsc --noEmit
git diff --check
npm run build
```

O build exibiu somente avisos já conhecidos do projeto sobre imports dinâmicos e chunks grandes; não houve erro de compilação.

## Fora do escopo

Não foram executados commit, push, deploy, aplicação de migration, alteração de Edge Function ou consulta/alteração de dados remotos.
