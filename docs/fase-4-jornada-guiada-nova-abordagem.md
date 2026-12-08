# Fase 4 — jornada guiada de Nova abordagem

A jornada agora continua no mesmo UUID criado pela entrada da Fase 3. Depois da confirmação e da criação idempotente do rascunho, o sistema apresenta uma pergunta por vez e não chama o formulário legado nem cria uma segunda abordagem.

## Perguntas por contexto

Para pessoa, a sequência é: motivo, local, atendimento, providência, observações, GM de apoio, anexos e finalização.

Para veículo, a sequência inclui placa, marca/modelo e cor, condutor, motivo, local, atendimento, providência, observações, GM de apoio, anexos e finalização. Os dados já confirmados pela busca aparecem preenchidos e podem ser complementados antes do avanço.

A interface mostra o progresso, permite voltar e editar respostas, mantém um resumo antes da finalização e apresenta perguntas em linguagem natural. Cada alteração usa a whitelist de campos da Fase 2 e passa pelo autosave coalescido. A tela mostra “Alteração pendente”, “Salvo agora no servidor” ou erro de salvamento conforme o retorno real do Supabase.

## Rascunho, anexos e finalização

O componente `ApproachGuidedForm` recebe o contexto, o UUID retornado por `gm_start_approach_draft` e a identidade confirmada. O autosave atualiza somente a tabela correspondente e exige que o registro permaneça ativo. O botão “Salvar e sair” aguarda o flush das respostas antes de voltar à Central.

Os anexos usam `OccurrenceAttachments` em modo completo e continuam seguindo a política existente de tamanho, tipo, hash e bucket privado. O upload é feito antes da finalização e reaproveita a função idempotente de anexos da aplicação.

A finalização exige motivo, local e GM de apoio. Depois dos autosaves e dos anexos, a jornada chama `finalizarAbordagem` com o mesmo UUID e mostra um resumo do registro finalizado. A Central continua sendo o ponto de acesso para detalhes, PDF, retificação e conversão em ocorrência.

## Arquivo principal

- `client/src/components/approaches/ApproachGuidedForm.tsx`: perguntas, progresso, autosave, anexos e finalização.
- `client/src/pages/ApproachJourney.tsx`: entrega do UUID criado para a jornada guiada.
- `client/src/lib/approachDraft.ts`: coalescência e flush do autosave.
- `client/src/lib/approachJourneyApi.ts`: whitelist e atualização parcial no Supabase.
- `client/src/index.css`: layout da jornada, estados de salvamento e resumo final.

## Limitações desta fase

A retomada após recarregar a página ainda depende de uma rota explícita para transportar o UUID e o contexto de forma segura. Nesta implementação, o handoff ocorre imediatamente na mesma sessão, sem navegar para o formulário legado.

A tela final não duplica as ações de PDF e conversão. Ela direciona o guarda para a Central, onde essas funções já preservam as permissões, os anexos privados, a auditoria e os vínculos existentes.

O histórico completo continua limitado ao resumo e aos detalhes autorizados existentes. A paginação adicional da capivara e a retomada de rascunhos serão tratadas na próxima etapa de endurecimento do fluxo.

## Validações

- `npm test`: 95 testes aprovados.
- `npx tsc --noEmit`: aprovado.
- `npm run build`: aprovado.
- `git diff --check`: aprovado.

O build mantém somente os avisos conhecidos sobre chunks grandes e imports dinâmicos/estáticos. Nenhum teste criou dados operacionais no Supabase ativo.
