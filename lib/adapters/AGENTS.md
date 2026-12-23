# adapters

<!-- agents-index:begin -->
## Index

### `kabum.js`

| Function | Lines | Parameters | Description |
| --- | --- | --- | --- |
| `extractNextData` | 22-31 | `html` | Extrai e analisa o JSON embutido da página. |
| `toOffer` | 37-50 | `candidate` | Normaliza candidato da Kabum para o formato de oferta. |
| `collectCandidates` | 57-100 | `data` | Coleta os objetos de produto espalhados pelo JSON da página. |
| `collectCandidates.walk` | 60-97 | `value, parentName` | Percorre o JSON procurando objetos de produto com preço. |
| `byPrice` | 106-110 | `a, b` | Ordena ofertas pelo menor preço primeiro. |
| `parseKabumSearchHtml` | 118-126 | `html, board` | Ofertas da página de busca da KaBuM!. |
| `metaTitle` | 133-138 | `html` | Título vindo das meta tags, para o fallback por JSON-LD. |
| `parseKabumProductHtml` | 147-177 | `html, board` | Oferta da página de produto da KaBuM!. |

### `listing.js`

| Function | Lines | Parameters | Description |
| --- | --- | --- | --- |
| `decodeEntities` | 20-32 | `value` | Decodifica as entidades HTML mais comuns nos títulos e preços. |
| `removeHiddenElements` | 42-53 | `html` | Remove elementos escondidos com display none inline. |
| `htmlToText` | 60-66 | `html` | Remove scripts e estilos e transforma o HTML em texto corrido. |
| `parseCardPrices` | 73-101 | `text` | Classifica os preços de um cartão em Pix e cartão. |
| `truncateBeforeNextCard` | 108-113 | `text, from` | Corta o texto do cartão antes do título do cartão seguinte. |
| `parseListingHtml` | 122-179 | `html, board, baseUrl` | Extrai ofertas de uma página de busca renderizada. |

### `mercadolivre.js`

| Function | Lines | Parameters | Description |
| --- | --- | --- | --- |
| `MlApiError.constructor` | 35-40 | `message, status` | Guarda mensagem e status devolvidos pela API. |
| `notConnectedError` | 46-50 | none | Cria o erro marcado como Mercado Livre não conectado. |
| `blockedStatus` | 56-58 | `collectedAt` | Devolve o estado bloqueado do Mercado Livre com o motivo da versão 2. |
| `postToken` | 66-88 | `params, fetchImpl` | Chama o endpoint de token com o corpo em formato de formulário. |
| `exchangeCode` | 94-106 | `options` | Troca o código de autorização por tokens. |
| `refreshAccessToken` | 112-124 | `options` | Renova o token de acesso. |
| `parseSearchResults` | 136-159 | `data, board` | Filtra os resultados da busca oficial para uma placa do catálogo. |
| `searchBoard` | 165-181 | `options` | Busca uma placa na API oficial com o token do aplicativo. |
| `createMlAuth` | 189-289 | `options = {}` | Guarda e renova as credenciais do aplicativo no cofre do DSH. |
| `createMlAuth.readPayload` | 196-200 | none | Lê o registro do aplicativo no cofre, se houver. |
| `createMlAuth.writePayload` | 202-204 | `payload` | Grava o registro do aplicativo no cofre por escrita serializada. |

### `vtex.js`

| Function | Lines | Parameters | Description |
| --- | --- | --- | --- |
| `readOffer` | 20-29 | `offer` | Lê preço, estoque e vendedor do primeiro vendedor do item. |
| `parseVtexSearch` | 38-67 | `data, board, baseUrl` | Converte a resposta da busca VTEX em ofertas da placa. |
| `parseVtexHtml` | 77-93 | `html, board, baseUrl` | Aceita o JSON cru da API e também o JSON embrulhado em página do navegador, onde o corpo vem dentro de um elemento pre escapado. |
<!-- agents-index:end -->
