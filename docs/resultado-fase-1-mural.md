# Resultado da Fase 1 — navegação, redesenho e contrato do Mural

**Data:** 6 de dezembro de 2026. **Projeto Supabase:** `wswezvcxfljzcttpqkch`. **Migration aplicada:** `20261206102722_mural_contract_storage`.

## Implementado

- Rota protegida `#/mural`, incluindo reconhecimento de link legado `#mural`, restauração de sessão, redirecionamento após logout e renderização dentro do shell autenticado.
- Atalho “Mural de avisos” no painel “Mais”, sem novo item na barra inferior principal.
- Destino nativo `#/mural` para notificações cujo tipo ou link contenha “mural”, incluindo `new_mural` e o `#mural` legado.
- Nova tela-base responsiva, com identidade visual do Novo App, busca/filtros e categorias previstos, aviso explícito de que operações ainda virão nas fases seguintes e sem registros fictícios. Os controles estão intencionalmente desativados até a integração de dados.
- Migration aditiva e limitada aos objetos do Mural: acrescenta `localizacao`, `tag` e `atualizado_em`; mantém as quatro categorias já aceitas e acrescenta `alerta` e `informativo`; atualiza `atualizado_em` em alterações; garante índice único para `(aviso_id, usuario_id)` em `mural_reações`; e cria policies de inserção/exclusão para imagens no bucket privado `anexos`.

## Segurança e limites

A policy de upload exige perfil ativo e manager, bucket `anexos`, prefixo `<perfil>/mural/<aviso_uuid>/<arquivo_uuid>.<extensão>`, MIME de imagem suportado e tamanho de até 1 MiB. A policy de exclusão está limitada ao mesmo prefixo do perfil atual. A leitura permanece sob a policy privada existente; nenhuma URL pública foi criada. Não houve alteração da RLS geral nem de policies de outros módulos.

O ambiente ativo não recebeu avisos, comentários, reações nem arquivos de teste. A tela ainda não consulta nem grava avisos: feed, filtros operacionais, publicação, edição, anexos e interações pertencem às fases funcionais seguintes. A migração geral de RLS permanece para o final, conforme solicitado.

## Verificações

- `npm run build` — passou; o Vite avisou que o chunk principal gerado excede 500 kB (513,51 kB), ponto não investigado nesta fase.
- `npx tsc --noEmit` — passou.
- `git diff --check` — passou.
- Leitura de verificação no Supabase confirmou as três colunas, o conjunto de seis categorias, o índice único, o trigger e as duas policies de Storage.
- Não foi feita homologação visual com sessão autenticada nem teste de upload/gravação; esses testes não foram simulados no projeto operacional.

Não foi feito commit, push ou publicação.
