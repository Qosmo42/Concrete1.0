# Sondagem de fontes e catálogo

Levantamento feito em 20 de dezembro de 2026, a partir deste ambiente, com leitura direta por HTTP e, quando necessário, com o Chromium instalado no cache do Playwright.

## Lojas

| Loja | Endereço de busca usado | Resultado |
|---|---|---|
| KaBuM! | Página do produto por código e busca `/busca/` | Leitura direta funciona. A página do produto traz Pix e cartão em `product.prices`. |
| Pichau | `/catalogsearch/result/?q=` | Direto devolve 403. Pelo Chromium abre com preços. |
| Terabyte | `/busca?str=` | Direto devolve 403. Pelo Chromium abre com preços. |
| Gigantec | `/catalogsearch/result/?q=` | Direto devolve 403. Pelo Chromium abre com preços. |
| Guerra Digital | `/search/?q=` | Pelo Chromium abre com o modelo e preços. O endereço foi descoberto no formulário da página inicial. |
| FGTEC | `/catalogsearch/result/?q=` | Leitura direta respondeu citando o modelo. |
| CIA PC | `/loja/busca.php?loja=ppqeeyus&palavra_busca=` | Página responde "produto não encontrado" para B760M-A D4. Sem oferta honesta até existir anúncio. |
| Alligator Shop | `/produtos?q=` | Pelo Chromium abre e lista modelos do catálogo, como a MSI PRO B760M-P DDR4. |
| ITX Gamer | `/busca?str=` | Abre, mas sem o modelo no texto nos primeiros segundos. Fica como sem oferta ou erro conforme a coleta. |
| Patoloco | `/busca/?buscar-por=` | A busca do modelo não retornou resultados no teste. |
| Mercado Livre | API oficial e listagem | API sem credencial devolveu 403 "forbidden". A listagem parou no login mesmo no Chromium. Bloqueado na versão 1, com entrada pela API oficial na versão 2. |

## Lojas adicionadas em 21 de dezembro de 2026

| Loja | Endereço de busca usado | Resultado |
|---|---|---|
| ChipArt | `/catalogsearch/result/?q=` | Loja de informática gaúcha fundada em 2003, com CNPJ no site. Busca responde, mas retornou 0 produtos para os termos do catálogo, incluindo DS3H DDR4 e PRO B760M-P DDR4. Entra como fonte legível hoje sem oferta. |
| HardStore | `/shop/catalog?filter_search=` | Loja de informática de Porto Alegre e Caxias do Sul, com CNPJ no site. Busca responde e a coleta achou a MSI PRO B760M-P DDR4 por leitura direta. Cartões esgotados são rejeitados pela regra de disponibilidade. |
| Havan | `/catalogsearch/result/?q=` | Busca genérica por placa-mãe B760m retornou "não encontramos". Sem sortimento dessas placas, não foi adicionada. |
| InfoStore, Kalunga, Fujioka e Fast Shop | padrão de busca não descoberto na sondagem | Ficaram fora por falta de padrão de busca legível hoje, não por juízo de confiança. |
| Magazine Luiza e Casas Bahia | direto devolve 403 | Ficaram fora nesta rodada: bloqueio ao robô e modelo de marketplace com vendedor terceiro, que mistura importado. |
| InfoStore | API VTEX `/api/catalog_system/pub/products/search?ft=` | Adicionada no mesmo dia e coletada ao vivo: Gigabyte B760M Gaming Plus WiFi DDR4 a R$ 1.299,95 no cartão, por leitura direta da API. |
| Fast Shop | API VTEX `/api/catalog_system/pub/products/search?ft=` | Adicionada no mesmo dia: a busca genérica por placa-mãe B760m retornou 4 resultados de vendedor parceiro com preço e estoque na API, mas nenhuma placa do catálogo hoje. |
| Fujioka | busca VTEX com mesmo modelo da InfoStore | Não entrou: a página de resultados não renderizou produtos na sondagem com navegador. |
| Kalunga | busca `/busca/1?q=` | Não entrou: a busca por placa-mãe B760m retornou só placa decorativa. Sem sortimento de placa-mãe. |

## Outros chipsets LGA 1700 conferidos em 21 de dezembro de 2026

* **B660**: ASUS Prime B660M-A D4 e ASUS TUF Gaming B660M-PLUS D4 têm 4 x DIMM na ficha técnica oficial da ASUS Brasil. Entraram no catálogo, mas hoje estão sem oferta nas lojas sondadas: a KaBuM! não lista as duas, e na Guerra Digital a TUF B660M-PLUS D4 aparece esgotada. O painel mostra sem oferta enquanto não voltar estoque.
* **Z690**: existem modelos DDR4, como Prime e TUF Z690 D4, em geral ATX e de faixa premium. A sondagem na KaBuM! não retornou oferta desses modelos. Não entraram no catálogo porque o recorte inicial é de placas mATX de custo menor. Se o formato ATX interessar, os modelos podem ser adicionados com a mesma conferência de ficha oficial.
* **H610**: quase toda a linha é de 2 slots. A ASUS Prime H610M-A D4, que o nome sugere ser a versão completa, tem 2 x DIMM na ficha oficial brasileira. Fica fora do critério de 4 slots, assim como H610M-K, H610M-E, H610M-F e MSI PRO H610M-G conferidos na sondagem.

## Maxsun conferida em 21 de dezembro de 2026

* **Terminator B760M D4 V2 e Terminator B760M D4 WiFi V2**: 4 slots DDR4 com até 128 GB na ficha técnica das páginas de produto da Terabyte. Entraram no catálogo.
* **Challenger B760M-H**: 2 slots de memória DDR4 na página do produto da Terabyte. Fica fora do critério de 4 slots, assim como as demais Challenger de 2 slots.

## Placas do catálogo inicial

Critério de inclusão: socket LGA 1700 e 4 slots de memória DDR4.

| Placa | Conferência de 4 slots | Código na KaBuM! |
|---|---|---|
| ASUS Prime B760M-A D4 | Página oficial ASUS Brasil, ficha técnica com 4 x DIMM | 404816 |
| ASUS TUF Gaming B760M-Plus D4 | Página oficial ASUS Brasil, ficha técnica com 4 x DIMM | sem código confirmado |
| Gigabyte B760M Gaming Plus WiFi DDR4 | Título do anúncio na KaBuM! declara 4 slots | 1055366 |
| Gigabyte B760M DS3H DDR4 | Anúncio localizado na KaBuM!. A página oficial da Gigabyte bloqueia robôs, então a ficha não pôde ser lida neste ambiente | 429940 |
| MSI PRO B760M-P DDR4 | Título do anúncio na KaBuM! declara 4x DDR4 | 1055300 |

## Fora do catálogo inicial

* ASUS Prime B760M-K D4 e Gigabyte B760M Gaming AC DDR4: 2 slots, fora do critério.
* ASRock B760M Pro RS/D4: nenhuma oferta brasileira confirmada na sondagem. Na KaBuM! só apareceu a variante DDR5. Pode entrar em versão futura se houver anúncio e confirmação de slots.
* "MSI B760M Gaming Plus WiFi DDR4": nome não localizado como produto MSI. Os equivalentes MSI com 4 slots DDR4 entram pelo modelo PRO B760M-P DDR4.

## Casos que o filtro de título precisa rejeitar

* ASUS PRIME B760M-A WIFI II e B760M-A II: DDR5, apesar do nome quase igual.
* ASUS B760M-AYW WiFi D4: 2 slots. O token seguinte a "b760m" é "ayw", não "a".
* Gigabyte B760M Gaming AC DDR4 WiFi: 2 slots, sem a sequência "gaming plus wifi".
* MSI PRO B760M-P DDR5: token "ddr5" exclui mesmo com a sequência do modelo certa.
