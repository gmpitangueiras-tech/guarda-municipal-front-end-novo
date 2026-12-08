# Etapa 9 — Homologação, piloto e rollout

## Estado desta implementação

A implementação local da Etapa 9 adiciona controles reversíveis e testáveis ao frontend:

- `client/src/lib/offlineRollout.ts` centraliza o gate público do vault, a lista opcional de perfis de piloto e o limite total cifrado do navegador.
- `client/src/lib/offlineSync.ts` interrompe a sincronização quando o perfil não está no rollout e emite somente métricas técnicas sanitizadas.
- `client/src/pages/OcorrenciaNova.tsx` usa o gate por perfil para autosave, outbox e conclusão do BO Completo.
- `client/src/pages/OfflineVault.tsx` permite recuperar cofres existentes, mas exige que o perfil online esteja habilitado para criar um novo cofre.
- O vault mantém o limite máximo de 50 MiB e pode receber um limite menor por ambiente através de `VITE_OFFLINE_VAULT_MAX_BYTES`.
- A suíte `test:offline-rollout` cobre parsing de UUIDs, limite e descarte de campos desconhecidos da telemetria.

Nenhuma migration foi aplicada, nenhum projeto Supabase foi reativado, nenhum dado operacional foi criado e nenhum rollout foi ativado por esta etapa.

## Configuração segura por ambiente

O vault continua desligado por padrão. Em homologação autorizada, configure as variáveis públicas no build do frontend:

```env
VITE_OFFLINE_VAULT_ENABLED=true
VITE_OFFLINE_PILOT_PROFILE_IDS=<uuid-guarda-sintético>,<uuid-supervisor-sintético>
VITE_OFFLINE_VAULT_MAX_BYTES=52428800
```

Use somente UUIDs de contas sintéticas ou explicitamente aprovadas. Nunca coloque nome, matrícula, CPF, e-mail, token ou segredo nessas variáveis. A lista vazia preserva o gate anterior para ambientes controlados; para um piloto real, a lista deve ser preenchida e revisada antes do build.

Essa flag é somente controle de rollout. Ela não autoriza o usuário nem substitui `getUser()`, `gm_my_profile`, RLS ou as RPCs idempotentes. O servidor continua sendo a autoridade final.

## Telemetria

O sincronizador publica o evento de janela `gm:offline-rollout-telemetry` somente quando existe um host explicitamente interessado. O `detail` contém apenas:

- nome técnico (`sync_attempt`, `sync_result` ou `sync_error`);
- resultado técnico (`synced`, `retry_scheduled`, `needs_auth`, `stopped` ou `idle`);
- código sanitizado de erro;
- duração limitada em milissegundos;
- número limitado da tentativa.

O frontend não envia esses eventos pela rede, não grava em `localStorage`, URL, console ou cache e não inclui payload, relato, nomes, CPF, telefone, coordenadas, anexos, caminho do Storage, recibo ou chave de idempotência. Um coletor de homologação, se aprovado separadamente, deve assinar um contrato de privacidade antes de ouvir esse evento.

## Checklist de homologação

A homologação deve usar um projeto Supabase de teste ativo, usuários sintéticos Guarda/Supervisor/Administrador e RLS real. O projeto pausado não deve ser restaurado sem confirmação explícita de custo e impacto. A alternativa é Supabase local ou outro ambiente isolado autorizado.

1. Confirmar migrations, RPC idempotente, privilégios e policies no ambiente alvo; executar testes rollback-only ou sintéticos.
2. Criar somente dados sintéticos e registrar a versão do frontend, migration e configuração de flags.
3. Executar em Chromium Android e Safari iOS, ou na combinação oficialmente suportada.
4. Cobrir: criação offline, fechamento, recarga, reinício do navegador, desbloqueio com o mesmo perfil, edição, conexão, sincronização, resposta ambígua, retry, restart e troca de perfil no mesmo aparelho.
5. Confirmar que outro perfil não lista nem decripta o cofre e que perfil inativo/expirado não envia a fila.
6. Confirmar exatamente um pai, filhos, assinaturas e recibo quando a mesma intenção é reenviada.
7. Confirmar BO confirmado com anexos pendentes, sem duplicação de ocorrência ou metadata.
8. Confirmar quota, falha de IndexedDB, shell desatualizado, logout, atualização compatível e restauração da sessão.
9. Registrar evidências sem PII: versão, ambiente, navegador, resultado, código técnico e duração.

Gate de aprovação: `npm run build`, `npx tsc --noEmit`, todas as suítes locais e os testes de integração autorizados devem passar. O fato de o build local passar não comprova que as migrations estão instaladas no Supabase.

## Piloto

O piloto começa com a flag desligada e é habilitado somente em um build de homologação para contas sintéticas. Depois da aprovação, adicionar apenas os UUIDs dos guardas escolhidos. O limite recomendado é o menor valor que comporte a operação prevista; o código nunca permite ultrapassar 50 MiB.

Durante o piloto, acompanhar contagens agregadas por estado e código, sem registrar conteúdo. Revisar fila local, quota e erros de autenticação diariamente. A desativação da flag deve interromper novos autosaves/envios automáticos, mas não deve apagar o vault, os rascunhos ou a outbox cifrada. O proprietário deve continuar podendo recuperar/exportar localmente conforme a política aprovada.

Antes de qualquer build produtivo, obter aprovação separada para migration/deploy, custo do projeto e janela de rollout. Esta documentação não é autorização para publicar.

## Rollback

1. Publicar um build com `VITE_OFFLINE_VAULT_ENABLED=false` ou remover a lista de piloto.
2. Interromper novos envios automáticos e orientar sincronização manual somente após a causa ser compreendida.
3. Não apagar IndexedDB, não limpar a outbox e não reverter migration que já tenha recebido recibos.
4. Preservar leitura/retomada local conforme a política de retenção e fornecer instrução segura ao proprietário do aparelho.
5. Investigar por códigos agregados, reproduzir em homologação e só reabrir o piloto após nova aprovação.
6. Se houver recibos server-side, elaborar plano de retenção antes de qualquer alteração de schema; a idempotência deve continuar capaz de reconhecer retries antigos.

## Riscos e gates restantes

A etapa de código não substitui a homologação real. Ainda dependem de autorização e execução controlada: ativar/restaurar ambiente Supabase, confirmar estado implantado de RLS e migrations, executar testes em dispositivos reais, revisar a política de retenção/cota e aprovar o rollout produtivo. O repositório BO Mobile permanece somente leitura.
