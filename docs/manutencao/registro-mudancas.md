# Registro de mudanças — ParkFlow 2.2

Este registro resume alterações de escopo e arquitetura que fazem parte da base atual. Datas e descrições não devem ser interpretadas como commits Git: o histórico de versionamento real precisa ser produzido pelos estudantes.

| ID | Tipo | Mudança | Impacto/verificação |
|---|---|---|---|
| CH-01 | Arquitetura | Separação apresentação/aplicação/domínio/infraestrutura | Revisão de imports e testes independentes da UI. |
| CH-02 | Persistência | SQLite com repositório, seed idempotente e registro ativo | Testes de reabertura e preservação de dados. |
| CH-03 | Escopo | Remoção da busca por vagas disponíveis | Nenhuma tela/serviço de busca de destino permanece no fluxo ativo. |
| CH-04 | Escopo | Remoção de categorias | Modelo e tabela `spots` sem coluna `category`. |
| CH-05 | Estados | Remoção de `reservada` | Valores legados migram para bloqueada; schema atual aceita três estados. |
| CH-06 | Interface | Menu sem aba de planta; planta embutida no motorista e operador | Menus e índice de páginas alinhados. |
| CH-07 | Operador | Remoção de gestão de trechos | Não há controle no UI/serviço; rotas continuam sobre o grafo de pedestres. |
| CH-08 | Fluxo do motorista | Senha operador, filtros, confirmação, Enter e estados dos botões | Testes de domínio e critérios manuais no Windows. |
| CH-09 | Planta | Mudança para estacionamento integrado ao piso do shopping, com 94 boxes e oito referências | Geometria, rede, preview e migração compartilhados. |
| CH-10 | Renderização | Boxes individuais por `QGraphicsRectItem` e cena construída atomicamente | Teste Qt QT01 precisa rodar com PySide6. |
| CH-11 | API Qt | Troca de chamada inválida `QGraphicsScene.addRoundedRect` por `QPainterPath.addRoundedRect` + `QGraphicsScene.addPath` | Corrige interrupção da criação de cena; teste de contrato e teste Qt. |
| CH-12 | Migração | Migração da versão legada para v9 e evolução geométrica v10 | Preserva estados válidos e carro ativo; normaliza a topologia de pedestres. |

## Análise de impacto para mudanças futuras

1. Identificar RF/RNF e regra de negócio afetados.
2. Atualizar modelo, serviço e repositório, se necessário.
3. Atualizar `map_definition.py` e incrementar versão quando a geometria/topologia mudar.
4. Atualizar a apresentação e os elementos gráficos.
5. Atualizar testes de domínio, persistência, cena Qt e conectividade.
6. Atualizar manuais, requisitos, matriz, UML, preview e relatório.
7. Fazer backup e testar migração de um banco legado antes de distribuir.

| CH-13 | Geometria | Elevadores movidos para círculos indicados; barras centrais removidas; baias laterais horizontais | Layout v10, grafo pedestre e prévias SVG/PNG atualizados; sem novas ruas entre vagas laterais. |

| CH-14 | Planta | Remoção dos segmentos de rua desenhados até os elevadores, mantendo a ligação lógica de pedestres | Prévia SVG/PNG e teste da ausência dos segmentos; teste de rota a partir dos elevadores. |
| CH-15 | Corretiva / interação | Elementos decorativos passam a ignorar mouse; apenas vagas e referências de acesso aceitam cliques. O evento válido não é encaminhado à classe-base após atualização síncrona da cena. | Contratos de interação, teste Qt de clique decorativo e teste de substituição síncrona de cena (quando PySide6 estiver disponível). |


| CH-16 | Corretiva / interação | A interação passou a ser centralizada na view: todos os itens têm eventos Qt nativos desativados; hit-testing considera apenas o item visual superior; eventos nunca são repassados à cena ou classe-base; pan é manual. | Contratos sem Qt, testes Qt para adorno sobreposto, rótulo-filho, clique decorativo e clique válido após troca síncrona da cena. Sem mudança geométrica ou migração SQLite. |

| CH-17 | Identidade visual | Substituição do símbolo antigo pelo símbolo aprovado com carro e marcador de localização; PNG e ICO transparentes, além da composição horizontal sem fundo | Conferência de dimensões, canal alfa, formatos PNG/ICO e referências em MainWindow, QApplication e PyInstaller; sem mudança no SQLite. |


## Versão 2.5 — navegação por instrução e distância estimada

- Cada instrução agrupada passa a apontar para o índice do nó em que o segmento termina.
- “Próxima etapa” avança o marcador até o fim desse segmento, e não uma aresta interna.
- Barra de progresso e linha selecionada acompanham a quantidade de instruções.
- Distância exibida em metros estimados com escala 2,50 m / 29 unidades internas.
- Não altera a geometria, os estados, a persistência ou a versão do schema SQLite.


| CH-18 | Corretiva / persistência | O repositório fecha explicitamente cada conexão SQLite interna após commit/rollback; impede que chamadas concluídas mantenham o banco aberto no Windows | Context manager privado `_connection()` utilizado em todas as operações internas; teste de fechamento da conexão. Sem migração de schema. |
| CH-19 | Corretiva / interação | Eventos de mouse são interceptados em `viewportEvent` antes de chegarem ao despacho nativo da `QGraphicsView`; seleção e pan continuam explícitos | Testes de contrato atualizados e testes Qt existentes para clique inerte, overlay, seleção de vaga/acesso e substituição síncrona da cena. Validação gráfica no Windows necessária. |

## Versão 2.6 — correções de bloqueio SQLite e interação da planta

- O repositório passou a usar `_connection()` para garantir fechamento dos handles SQLite internos em caminhos de sucesso e exceção.
- A `ParkingMapView` passou a consumir eventos do mouse no `viewportEvent`; o Qt não recebe press/release da cena e não pode iniciar interação nativa por engano.
- O hit-testing continua considerando somente o item visual superior, então uma decoração sobreposta bloqueia o clique na vaga abaixo.
- O pan manual por arraste foi preservado; clique simples sobre decoração é inerte.
- Geometria, 94 vagas, roteamento, ícones, persistência de dados e schema v10/schema 3 permanecem sem alterações.
