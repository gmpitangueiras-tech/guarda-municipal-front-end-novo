# Governança — Fase 6: privacidade, ciclo de vida e revisão de permissões

A Fase 6 adiciona à Governança Administrativa a camada de privacidade, ciclo de vida e revisão formal de permissões no frontend React/TypeScript.

## Entregas

- Seção de políticas de ciclo de vida com indicadores, prazos, status e revisão de base legal.
- Prévia de expurgo acionada somente por ação explícita. A operação é somente leitura e não exclui dados.
- Solicitação de exportação confidencial com finalidade, justificativa e escopo obrigatórios. A interface envia a solicitação para análise e não baixa conteúdo.
- Fila de exportações exibida sem exposição de conteúdo sensível.
- Registro de revisão de permissões com identificador do usuário, resultado e justificativa mínima.
- Confirmação antes das mutações, bloqueio contra duplo clique, mensagens de indisponibilidade e atualização da visão após sucesso.
- Navegação interna adicionada para a seção de Privacidade.

## Limites preservados

A tela não executa expurgo automático, não altera políticas, não altera permissões sem confirmação e justificativa, e não exibe CPF, senha, token ou credenciais. O frontend não usa fixtures como fallback de produção.

Os adaptadores continuam dependentes do contrato `admin-governance`. Quando o endpoint não está disponível, a tela apresenta indisponibilidade real e não simula sucesso.

## Validação

Foram executados `npx tsc --noEmit`, `git diff --check` e `npm run build`. Os avisos de imports dinâmicos e chunks grandes permanecem os avisos já existentes do projeto.
