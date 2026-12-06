# Fase 3 — contrato e camada de dados dos Relatórios Gerenciais

## Entrega local

Foi adicionada a camada tipada do cliente em `client/src/lib/reportsSchema.ts` e `client/src/lib/reports.ts`. A função pública `carregarRelatorios(filtro)` valida o período e chama exclusivamente `supabase.rpc("gm_relatorios_agregados", ...)` com `p_data_inicio`, `p_data_fim` e `p_tipo_ocorrencia`. A chamada não envia ID de usuário, perfil ou equipe: a sessão autenticada é a já mantida pelo cliente Supabase, e o escopo é determinado no servidor.

O módulo define tipos para o JSON `gm-relatorios-1` e normaliza a resposta recebida como `unknown`. A validação usa allowlists de tipos, categorias, status, situações, documentos, códigos de sincronia, status/fases de abordagens; confere período/fuso, campos obrigatórios, valores numéricos seguros e relações entre totais, distribuições e séries mensais. Também valida os rótulos controlados, a comparação com o período anterior e as amostras/cobertura das durações. Resposta malformada gera `RespostaRelatoriosInvalidaError`; filtros inválidos geram `ErroValidacaoFiltroRelatorios`.

A resposta vazia válida é preservada: totais podem ser zero, taxas sem denominador são `null`, e média/mediana de duração ficam nulas quando não existe amostra válida. Uma falha RPC nunca é convertida em um conjunto de zeros. Erros `42501` e `PGRST202` recebem mensagens específicas; outras falhas geram erro explícito e genérico para nova tentativa.

O período padrão é do primeiro dia do mês corrente até hoje, usando `America/Sao_Paulo`. Não foi introduzido cache persistente. Nenhuma página, rota ou componente visual foi criado nesta fase.

## Testes e verificações locais

Comando de testes: `npm run test:reports`. O runner nativo de testes do Node e o suporte embutido a remoção de tipos são usados sem instalar dependências adicionais. Os 7 casos cobrem resposta vazia, período padrão e validação de datas/tipo, versão e chaves obrigatórias, inconsistência entre totais/distribuições e as invariantes de média/mediana.

Verificações executadas:

- `npm run test:reports` — 7 testes aprovados.
- `npx tsc --noEmit` — aprovado.
- `npm run build` — aprovado. O Vite mantém o aviso já emitido sobre um chunk minificado maior que 500 kB.
- `git diff --check` — aprovado.

## Limitações e próximos passos

A migration da Fase 2 permanece somente no repositório e **não foi aplicada ao Supabase ativo**. Portanto, não houve chamada integrada à RPC, teste com JWT real de Guarda/Supervisor/Administrador, nem teste de autorização em PostgreSQL. A instância de homologação está inativa, conforme registrado em `docs/relatorios-fase-2-rpc.md`. Os testes desta fase validam localmente filtros e normalização do contrato; não substituem testes de integração autenticados quando houver ambiente de homologação autorizado.

As políticas de leitura direta nas tabelas-base seguem inalteradas; a pendência da migração geral de RLS permanece para o final do plano. O BO Mobile também não foi alterado. A interface e a rota pertencem à Fase 4 e não fazem parte desta entrega.
