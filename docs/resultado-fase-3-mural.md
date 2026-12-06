# Resultado — Fase 3: anexos privados do Mural

## Implementado

- `client/src/lib/muralMedia.ts` valida referências de imagem estritamente no layout privado `<perfil_uuid>/mural/<aviso_uuid>/<arquivo_uuid>.<jpg|jpeg|png|webp>`, e prepara imagens no navegador para os formatos JPEG, PNG ou WebP, até 1 MiB. Imagens maiores ou formatos compatíveis com o navegador são reduzidos/recodificados; arquivos sem suporte ou acima do limite de processamento local recebem erro.
- `client/src/lib/mural.ts` exporta o limite de seis imagens por aviso e implementa `uploadMuralImages`. A operação exige perfil ativo, envia somente ao bucket privado `anexos`, usa paths gerados com UUID seguro, content type aceito pela policy e não constrói URLs públicas. O limite é contado conservadoramente com os metadados já gravados e a imagem legada em `imagem_url`.
- O vínculo dos uploads é feito em um único `UPDATE` condicionado a `atualizado_em`, com preservação do array de metadata existente. Metadados inválidos/ilegíveis fazem a operação parar antes do upload, evitando sobrescrita. Falhas de upload tentam remover apenas o path gerado para aquele arquivo; falha ou incerteza de limpeza é devolvida à UI. Em falha no vínculo, a limpeza também é limitada aos paths criados nesta chamada. Se a resposta do `UPDATE` se perder, a rotina tenta verificar o vínculo; quando não consegue confirmar o resultado, não apaga o arquivo e sinaliza que o estado precisa ser verificado antes de reenviar.
- `client/src/components/mural/PrivateMuralImage.tsx` baixa o objeto por sessão autenticada, usa URL `blob:` temporária e a revoga na troca/desmontagem.
- `client/src/components/mural/MuralMediaGallery.tsx` apresenta miniaturas e visualizador responsivo para paths privados válidos, corrige a indexação após filtrar anexos e reporta referências legadas não exibíveis, sem removê-las.
- `client/src/components/mural/MuralImageAttachments.tsx` oferece seleção limitada a seis, processamento e prévias locais com revogação das URLs, estados de envio/erro e callback para reenviar somente rascunhos pendentes. Paths cujo vínculo ou limpeza não foi confirmado são apresentados para verificação e bloqueiam novos reenvios até a conferência; a interface não tenta apagar anexos existentes.
- `client/src/index.css` recebeu estilos responsivos, foco visível, mensagens de estado e modal para os novos componentes.

## Limites e segurança

Os componentes de anexos foram deixados prontos para o composer da Fase 4, mas **a tela do Mural ainda não os instancia nem está conectada ao fluxo de publicação**. Nenhum objeto foi enviado ao Storage como teste e nenhum dado operacional foi gravado. Não houve alteração de policy/RLS nesta fase, uso de service-role, geração de URL pública, remoção de anexos legados, alteração do repositório BO Mobile, commit, push ou publicação.

O update otimista usa `atualizado_em` como versão. A efetividade dessa condição depende do comportamento real de atualização desse campo no banco/trigger; deve ser confirmada em homologação antes de confiar no controle de concorrência. Em caso de erro de transporte no update, a rotina prioriza não apagar objetos quando o vínculo possa ter sido aplicado, informando o estado inconclusivo.

## Verificações executadas

- `npx tsc --noEmit` — passou.
- `npm run build` — passou. O Vite exibiu aviso de chunks maiores que 500 kB, sem falha de build.
- `git diff --check` — passou.
- `git -C /home/ubuntu/work/bomobile status --short` — sem alterações.

## Pendências para homologação e continuação

1. Integrar `MuralImageAttachments` ao `MuralComposer` na Fase 4, mantendo o aviso criado quando ocorrer falha no upload e oferecendo reenvio apenas das imagens pendentes.
2. Em projeto de homologação com contas de teste, verificar leitura e upload autenticados, rejeição de formatos/tamanhos inválidos pela policy, limite de seis, cleanup restrito, concorrência do `atualizado_em`, tratamento de falha de rede ambígua, feedback acessível e revogação dos blobs. Não executar esses testes com posts ou arquivos operacionais.
3. Revisar no fluxo integrado como a interface recupera um aviso criado se o upload falhar e como reconcilia o estado de vínculos incertos, antes de habilitar edição/remoção de anexos existentes.
