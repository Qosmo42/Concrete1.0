# Matriz de rastreabilidade — ParkFlow 2.2

A matriz reflete o escopo vigente: registrar o próprio carro e encontrar a rota de pedestres até a vaga. Busca de vagas disponíveis, categorias, reserva e gestão de trechos não fazem parte do produto.

## 1. Requisitos, casos de uso e componentes

| Requisito | Caso de uso | Componentes | Evidência/teste |
|---|---|---|---|
| RF01 | UC01 | `MainWindow._build_home` | M01 |
| RF02–RF03 | UC02/UC04 | `ParkingMapView`, `map_definition.py`, `SpotStatus` | CT01, CT02, QT01 |
| RF04 | UC02 | `ParkingMapView.mousePressEvent`, `_on_spot_clicked` | QT01 |
| RF05–RF06 | UC02 | `_select_car_code`, `QLineEdit.returnPressed` | M02 |
| RF07–RF10 | UC03/UC06 | `ParkingService`, `ParkingRepository`, `active_parking` | CT03–CT07 |
| RF11–RF14 | UC04 | `origin_options`, `_origin_combo`, `RouteGraph` | CT08, CT09 |
| RF15–RF18 | UC04/UC05 | `find_car_route`, `RouteGraph`, `_advance_route`, `_reset_route` | CT10–CT13 |
| RF19–RF20 | UC06 | `_end_parking`, botões habilitados pelo estado ativo | CT04, M03 |
| RF21–RF22 | UC01/UC10 | `counts`, `_refresh_all`, `QProgressBar` | CT05, M04 |
| RF23 | UC08 | `operator_search`, `_refresh_operator_table` | CT14, CT15 |
| RF24 | UC07 | `MainWindow._show_page` | M05 |
| RF25–RF26 | UC09 | `change_spot_status`, `update_spot_status` | CT16, CT17 |
| RF27 | UC02/UC04/UC09 | `ParkingMapView.wheelEvent`, `reset_zoom` | QT01, M06 |
| RF28–RF29 | UC02 | `ParkingRepository.initialize`, `complete_display_spots`, `refresh_map` | CT18–CT25, QT01 |
| RF30 | todos | logger, `_feedback`, diálogos | inspeção manual e logs |

## 2. IDs de casos de teste

| ID | Função coberta | Arquivo/teste |
|---|---|---|
| CT01 | Seed com 94 vagas sem categorias | `test_seed_has_94_categoryless_spots_and_side_rows` |
| CT02 | Grafo de pedestres gerado sem gestão de trechos | `test_generated_pedestrian_graph_has_edges_and_no_operator_edge_management` |
| CT03 | Registro ativo persiste após reabrir repository | `test_active_car_persists_after_repository_reopen` |
| CT04 | Encerramento libera vaga | `test_end_parking_removes_active_record_and_releases_spot` |
| CT05 | Contagens/estados persistem e conflito do veículo ativo é rejeitado | `test_operator_change_persists_and_active_car_conflict_is_rejected` |
| CT06 | Seed não sobrescreve dados | `test_seed_never_overwrites_existing_data` |
| CT07 | Vaga bloqueada/ocupada não pode receber registro e não substitui ativo | `test_blocked_destination_rejects_car_registration`, `test_register_rejects_occupied_spot_without_creating_active_parking`, `test_invalid_registration_does_not_replace_existing_active_car` |
| CT08 | Opções incluem oito acessos/elevadores e todas as vagas | `test_origin_options_include_all_shopping_accesses_elevators_and_spots` |
| CT09 | Rota começa em qualquer vaga | `test_route_can_start_from_any_parking_spot` |
| CT10 | A* encontra menor caminho | `test_astar_finds_expected_shortest_path` |
| CT11 | Grafo desconectado informa ausência de rota | `test_disconnected_graph_reports_no_route` |
| CT12 | Aresta bloqueada é evitada | `test_blocked_edge_is_avoided_when_alternative_exists` |
| CT13 | Estratégia Dijkstra substitui A* | `test_dijkstra_strategy_can_be_substituted` |
| CT14 | Pesquisa combina estado e código | `test_operator_search_filters_by_status_and_code_only` |
| CT15 | Serviço aceita estado string vindo do combo | `test_operator_search_accepts_string_state_from_qt_combo` |
| CT16 | Migração de esquema e estado reservado legado | `test_legacy_database_migrates_categories_away_and_keeps_active_car`, `test_legacy_reserved_status_is_removed_from_current_schema` |
| CT17 | Integridade e proteção do veículo ativo | `test_operator_change_persists_and_active_car_conflict_is_rejected` |
| CT18–CT25 | Reconciliação de geometria, estados e tabelas incompletas | testes `test_layout_*`, `test_v*`, `test_empty_spots_table_*` em `test_persistence_and_services.py` |
| CT26 | Layout não sobreposto e rota de todas as origens | `test_real_parking_layout_has_no_overlaps_and_all_origins_reach_car_spots` |
| CT27 | Migração limpa bloqueios administrativos antigos | `test_layout_migration_clears_old_manual_corridor_blocks` |
| CT28 | Rota pedestre bidirecional | `test_pedestrian_path_is_available_in_both_directions` |
| CT29 | Cena Qt cria 94 retângulos e clique seleciona A01 | `test_qgraphics_scene_contains_94_individual_selectable_spot_items` (requer PySide6) |
| CT30 | Cena não chama API inexistente do QGraphicsScene | `tests/test_presentation_contract.py::test_map_renderer_uses_supported_qgraphicsscene_api` |
| CT31 | Planta de consulta antes do banco | `test_repository_can_start_lazily_and_build_read_only_map_before_sqlite` |

## 3. Critérios de aceitação manual

| ID | Procedimento | Resultado esperado |
|---|---|---|
| M01 | Abrir o app | Visão geral com 94 vagas, contadores e barra de ocupação. |
| M02 | Digitar código e pressionar Enter | Vaga existente selecionada; inválida mostra aviso. |
| M03 | Sem carro ativo e após encerrar | Botão Encerrar desabilitado e visualmente apagado. |
| M04 | Comparar barras da visão geral e do operador | Mesmo percentual e contagem. |
| M05 | Abrir operador com senha errada | Aviso e nova solicitação até acertar ou cancelar. |
| M06 | Usar roda e arraste no mapa | Zoom limitado, pan disponível. |
| M07 | Tentar registrar vaga ocupada/bloqueada | Aviso explícito; nenhum registro alterado. |
| M08 | Registrar carro, fechar e abrir app | Veículo e estado recuperados. |
| M09 | Escolher cada acesso/elevador e vagas como origem | Rotas calculadas até o veículo ativo. |
| M10 | Alterar estado de vaga sem veículo ativo | Banco, tabela, mapa e métricas atualizam sem reiniciar. |

## 4. Rastreabilidade das versões da planta

`map_definition.py` fornece a geometria e o grafo; o preview SVG é gerado pelo mesmo módulo. `ParkingMapView` reconstrói a cena temporariamente e só instala a cena após confirmar os 94 códigos. O teste Qt CT29 é a evidência de execução real do componente gráfico; neste ambiente ele não roda porque PySide6 não está instalado, então deve ser executado no Windows do projeto.
