# Documento de arquitetura — ParkFlow 2.2

## 1. Visão geral

O ParkFlow é um aplicativo desktop offline para registrar a vaga do veículo e encontrar o caminho de pedestres de uma origem escolhida manualmente até esse veículo. A arquitetura tem quatro camadas e uma única fonte canônica para a geometria do estacionamento.

```text
PySide6 / MainWindow / ParkingMapView
                 │
                 ▼
          ParkingService
                 │
         ┌───────┴────────┐
         ▼                ▼
  Domain / RouteGraph   ParkingRepository
  A* / Models               │
                            ▼
                         SQLite
```

## 2. Camada de apresentação

`presentation/main_window.py` organiza as três áreas do menu: Visão geral, Encontrar meu carro e Área do operador. O mapa aparece na página do motorista e na página do operador; não existe aba autônoma de planta.

`presentation/map_view.py` utiliza `QGraphicsView`/`QGraphicsScene` e delega a resolução do alvo à política pura `presentation/interaction_policy.py`. A planta-base, os corredores e os pontos de acesso são itens de cena; cada vaga é um `QGraphicsRectItem` independente. O item principal armazena `ROLE_KIND='spot'` e `ROLE_VALUE=<código>`, e seus filhos exibem código e selo de estado. Antes de instalar a cena, `_configure_scene_interaction` desativa os eventos nativos de mouse (`Qt.NoButton`) e as flags de seleção/movimento/foco em absolutamente todos os itens, inclusive vagas e referências. A seleção é feita exclusivamente pela `ParkingMapView`, por hit-testing manual.

O hit-testing considera somente o primeiro item visual na posição do cursor e sobe pela cadeia de pais desse item. Isso permite clicar nos rótulos que são filhos de uma vaga/elevador, mas impede que uma vaga atrás de uma seta, texto, corredor, linha ou outro adorno seja selecionada por baixo. Se o item superior não pertence à cadeia de uma vaga ou referência válida, o clique é consumido sem ação. Nenhum evento de mouse é delegado à implementação padrão de `QGraphicsView`/`QGraphicsScene`, inclusive após a emissão de sinais que podem reconstruir a cena sincronamente. O pan é implementado manualmente por arraste a partir de áreas não selecionáveis; o zoom permanece na roda do mouse.

A cena é construída em uma `QGraphicsScene` temporária. A construção inclui fundo, corredores, acessos, elevadores, rota, 94 boxes, legenda e título. Antes de trocar a cena visível, o código verifica que o conjunto de códigos gráficos é igual ao conjunto canônico. Se uma etapa falha, a cena anterior continua intacta e a falha é registrada em log.

A área administrativa pede a senha local `admin`. Uma senha incorreta gera aviso e abre uma nova tentativa; o usuário pode cancelar. A senha fixa é somente uma barreira acadêmica e não representa autenticação robusta.

## 3. Camada de aplicação

`application/services.py` contém `ParkingService`, que coordena os casos de uso sem SQL ou widgets:

- consultar vagas, métricas e o veículo ativo;
- validar e registrar uma vaga livre;
- encerrar o estacionamento após confirmação da interface;
- validar mudanças de estado do operador e proteger a vaga do veículo ativo;
- disponibilizar opções de origem;
- calcular rota de pedestres até a vaga ativa;
- combinar pesquisa por código e filtro de estado;
- produzir uma planta de contingência em modo somente consulta quando o armazenamento estiver indisponível.

Não existe método de busca de vaga disponível, filtro de categoria ou operação administrativa de bloquear trechos.

## 4. Domínio e planta geométrica

`domain/models.py` define:

- `ParkingSpot`: código, estado, coordenadas canônicas e nó de acesso;
- `SpotStatus`: `livre`, `ocupada` e `bloqueada`;
- `RouteNode`, `RouteEdge` e `RouteResult`;
- `RouteGraph`, `RouteStrategy`, `AStarStrategy` e `DijkstraStrategy`.

`domain/map_definition.py` é a fonte única de geometria, códigos e topologia. A planta 2D tem 94 vagas:

| Fileira | Layout | Boxes |
|---|---|---:|
| A | horizontal, borda superior | 20 |
| B | vertical, ilha central | 20 |
| C | vertical, face oposta de B | 20 |
| D | horizontal, borda inferior | 20 |
| E | lateral oeste, horizontal | 7 |
| F | lateral leste, horizontal | 7 |

A distribuição soma 94 boxes sem categoria. A/D e E/F são horizontais; somente B/C são verticais. Existem cinco corredores horizontais, duas ligações periféricas e dois corredores laterais, sem ruas adicionais entre as baias laterais. O desenho reserva espaço entre B e C para a circulação central e mantém as baias laterais próximas às conexões verticais. A geometria é original e inspirada na referência arquitetônica enviada para o trabalho; não é uma cópia de imagem/DWG.

Oito referências são opções de origem: seis acessos de pedestres ao shopping (entradas/saídas distribuídas pelo perímetro) e dois elevadores circulares azuis em (230, 535) e (1010, 535). Os conectores de rua visíveis junto aos elevadores foram removidos; as arestas lógicas de pedestres permanecem no grafo para que ambos continuem alcançáveis. As demais 94 opções são os próprios nós de acesso às vagas. Pontos genéricos dos corredores não aparecem no seletor.

`validate_layout_geometry()` valida total de vagas, códigos únicos, limites do canvas e colisão bidimensional entre todos os boxes. `build_complete_nodes()`, `build_seed_edges()` e `spot_access_edges()` constroem o grafo com 332 nós e 343 arestas na geometria atual. A suíte também verifica que cada referência e cada vaga pertence ao mesmo componente conectado.

## 5. Roteamento

O algoritmo padrão é A*. O custo `g(n)` soma o peso das arestas; a heurística `h(n)` é a distância euclidiana entre as coordenadas dos nós. Cada peso é igual ou superior ao deslocamento geométrico correspondente, portanto a heurística não superestima a distância restante. `DijkstraStrategy` pode substituir A* nos testes/diagnósticos sem alterar `ParkingService`.

A rede é exclusivamente pedestre e bidirecional. O roteador soma os custos das arestas em unidades internas. A apresentação converte esse total para metros estimados pela escala calibrada: 29 unidades internas (média das dimensões transversais de vagas B/C = 28 u e A/D/E/F = 30 u) correspondem a 2,50 m de largura de vaga. Assim, 1 unidade interna equivale a aproximadamente 0,08621 m. A largura de referência de 2,50 m foi escolhida dentro da faixa de 2,20 m a 2,70 m indicada para largura efetiva de vaga no [Manual Brasileiro de Sinalização de Trânsito — CONTRAN, Volume IV](https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/manual_vol_iv_2-1.pdf/%40%40download/file). Como a planta é esquemática, a distância é uma estimativa, não uma medição topográfica. O algoritmo ignora arestas marcadas como bloqueadas, mas não existe interface de gerenciamento desses trechos. A migração v10 limpa bloqueios manuais da topologia antiga para não deixar caminhos inacessíveis após a remoção daquela função administrativa.

## 6. Persistência

`infrastructure/database.py` implementa `ParkingRepository`, único módulo com SQL. O SQLite fica em `%LOCALAPPDATA%\ParkFlow\parkflow.db` no Windows e usa transações, `busy_timeout`, `foreign_keys` e WAL.

Tabelas atuais:

| Tabela | Responsabilidade |
|---|---|
| `app_meta` | versões do schema, seed e geometria |
| `spots` | código, estado, x/y, nó de acesso e índice da fileira |
| `route_edges` | origem, destino, custo e bloqueio técnico |
| `active_parking` | registro único do carro, chave singleton e data inicial |

Schema atual de `spots` não contém `category`; a restrição de estado permite somente `livre`, `ocupada` e `bloqueada`. `active_parking` referencia a vaga por chave estrangeira.

### 6.1 Inicialização e migração v10

A inicialização roda em transação `BEGIN IMMEDIATE`. O repositório lê os dados antigos antes de reconstruir o schema. A migração:

1. preserva os estados válidos dos códigos conhecidos;
2. converte `reservada`, `indisponivel` e estados desconhecidos em `bloqueada`;
3. preserva o veículo ativo e força sua vaga para `ocupada`;
4. adiciona vagas ausentes como `livre`;
5. atualiza todas as coordenadas e nós de acesso para a geometria canônica;
6. descarta a coluna antiga de categoria e metadados de circulação veicular;
7. reconstrói as arestas de pedestres do layout v10 sem reaplicar bloqueios manuais de uma gestão de trechos que não existe mais;
8. grava as versões do schema/layout e confirma a transação.

Se ocorrer exceção, a transação é desfeita. Faça backup de `%LOCALAPPDATA%\ParkFlow` antes da primeira abertura desta versão.

## 7. Padrões e princípios

- **Repository:** `ParkingRepository` isola o SQL e deixa os serviços testáveis sem widgets.
- **Strategy:** `RouteStrategy` encapsula algoritmos de caminho mínimo. `AStarStrategy` e `DijkstraStrategy` implementam o mesmo contrato e podem ser substituídas sem alterar o serviço.
- **Abstração/polimorfismo:** o serviço depende de `RouteStrategy`, não da implementação concreta do algoritmo; a chamada `strategy.calculate(...)` é resolvida polimorficamente.
- **Coesão e baixo acoplamento:** geometria não importa Qt; domínio não importa SQLite; widgets não executam SQL.
- **DRY/KISS:** regras e estados estão centralizados, sem criar uma hierarquia de tipos de vaga que deixou de fazer sentido depois da retirada das categorias.

## 8. Erros e observabilidade

O repositório é criado de forma tardia na inicialização da aplicação para que a janela desenhe primeiro a planta canônica. Falhas de armazenamento são registradas em `parkflow.log`. Se o SQLite não puder ser aberto, todos os boxes aparecem em cinza/bloqueados e gravações ficam desativadas, evitando sugerir disponibilidade que não foi confirmada. Falhas de renderização deixam a cena anterior ativa e são registradas com traceback.

## 9. Segurança e limites

- Senha `admin` é fixa no código para a apresentação e não protege dados como faria um sistema de autenticação.
- Não existe localização automática do motorista.
- A distância exibida é estimada em metros, baseada na escala de referência de vaga descrita acima; não é uma medição topográfica do estacionamento físico.
- Não há uso de rede, sensores, câmeras ou serviços externos.
- Apenas um estacionamento ativo pode existir por instalação.

## 10. Validação pendente

A suíte de domínio, roteamento, persistência e migração roda sem interface. O teste `tests/test_qt_map_render.py` abre a cena no modo Qt offscreen e verifica 94 itens gráficos e clique em A01 quando PySide6 está instalado. Este ambiente de reconstrução não tem PySide6, por isso esse teste é marcado como skipped aqui. A janela, interação com mouse, redimensionamento e build devem ser confirmados no Windows do projeto.


### Orientações e avanço sincronizado (versão 2.5)

O roteador agrupa nós consecutivos com a mesma direção em um único segmento reto. Para cada instrução de deslocamento, `RouteResult.instruction_targets` armazena o índice do nó final daquele segmento. `ParkingMapView` posiciona o marcador nesse índice conforme o número de instruções concluídas, e `MainWindow._advance_route` incrementa o progresso por `route.step_count`, não pela quantidade de arestas internas. A primeira linha (“Comece em…”) representa a origem; cada clique em “Próxima etapa” conclui um segmento inteiro e destaca a instrução correspondente. A distância total continua sendo a soma dos custos do grafo, convertida por `map_units_to_meters()` usando 2,50 m / 29 unidades internas. A escala é aproximada porque a planta é esquemática.
