# Manual técnico — ParkFlow 2.6

## 1. Ambiente e dependências

- Python 3.11+
- PySide6 6.7 ou superior (linha 6.x)
- SQLite (`sqlite3`, biblioteca padrão)
- pytest 8.x/9.x
- PyInstaller 6.x para o build final

Instalação de desenvolvimento no usuário Windows:

```bat
py -3 -m pip install --user -r requirements.txt
```

Execução:

```bat
py -3 run_parkflow.py
```

Testes:

```bat
py -3 -m pytest -q
```

## 2. Pontos de entrada

- `run_parkflow.py`: adiciona `src` ao caminho de import e inicia `parkflow.main`.
- `src/parkflow/main.py`: configura logging, cria QApplication, Repository, Service e MainWindow.
- `src/parkflow/presentation/main_window.py`: janelas, navegação, validações visuais e QSS.
- `src/parkflow/presentation/map_view.py`: QGraphicsScene/QGraphicsView, item gráfico por vaga e despacho manual de clique. `src/parkflow/presentation/interaction_policy.py`: política pura de resolução do alvo visual superior. Todos os itens usam `Qt.NoButton` e não são selecionáveis/movíveis pela cena nativa. A view faz hit-testing manual do item visual superior e só emite seleção para vaga/referência válida; um adorno superior bloqueia itens que estejam por baixo. O `viewportEvent` consome press, move, release e double-click antes do despacho nativo para a cena; os handlers auxiliares tratam seleção e pan manual por arraste em áreas não selecionáveis.
- `src/parkflow/application/services.py`: casos de uso.
- `src/parkflow/domain/map_definition.py`: códigos, coordenadas, nós e arestas canônicas.
- `src/parkflow/domain/routing.py`: RouteGraph, A* e Dijkstra.
- `src/parkflow/infrastructure/database.py`: SQLite, seed, migrações e Repository; operações internas usam `_connection()` para fechar explicitamente cada handle após commit/rollback.

## 3. Renderização Qt

Cada box é um `QGraphicsRectItem` independente. `ROLE_KIND` e `ROLE_VALUE` carregam tipo e código; os filhos apresentam rótulo e selo de estado. A cena é construída separadamente e só é instalada depois de verificar que 94 códigos únicos foram criados. Formas arredondadas da área externa são construídas com `QPainterPath.addRoundedRect()` e adicionadas por `QGraphicsScene.addPath()`; a classe `QGraphicsScene` não possui um método `addRoundedRect()`.

`ParkingMapView.rendered_spot_count`, `rendered_spot_codes` e `last_render_error` expõem informações úteis para os testes de integração. O teste em `tests/test_qt_map_render.py` é ignorado automaticamente quando PySide6 não está instalado; no ambiente Windows com requirements instalados ele abre a cena em modo offscreen e verifica clique em A01, bloqueio de clique por adorno sobreposto, clique inerte em corredor e resolução de rótulo filho para a vaga-pai.

## 4. Geometria e roteamento

A única fonte de geometria é `domain/map_definition.py`. `SPOT_DEFINITIONS` lista 94 códigos e seus centros; `spot_size()` fornece dimensões conforme orientação; `validate_layout_geometry()` verifica limites, códigos e sobreposições bidimensionais. `build_complete_nodes()`, `build_seed_edges()` e `spot_access_edges()` formam uma rede de pedestres conectada.

A* utiliza distância euclidiana como heurística admissível. Dijkstra pode ser injetado como outra `RouteStrategy`. `RouteResult.instruction_targets` associa cada instrução de deslocamento ao índice do nó final do segmento completo; `step_count` controla a barra de progresso e `marker_node_index()` resolve a posição do marcador. A escala `MAP_UNIT_TO_METERS` usa 2,50 m / 29 unidades internas, aproximando a largura transversal média das vagas B/C (28 u) e A/D/E/F (30 u). `map_units_to_meters()` converte o custo total do grafo para metros estimados. A largura de referência 2,50 m está dentro da faixa de 2,20–2,70 m do Manual Brasileiro de Sinalização de Trânsito (CONTRAN, Volume IV).

## 5. Persistência e migração

O repositório usa `%LOCALAPPDATA%\ParkFlow\parkflow.db` no Windows. A migração estrutural atual é layout v10/schema 3. Ela é transacional e reconcilia códigos, coordenadas, nós, arestas e estados. Estados legados desconhecidos/reservados tornam-se bloqueados; a vaga do carro ativo é ocupada. Categorias antigas são removidas, assim como metadados de circulação veicular. A rede de pedestres é refeita e bloqueios de trechos antigos são limpos porque não há mais gerenciamento desses trechos pelo operador.

Não apague o banco para corrigir a planta. Copie a pasta `%LOCALAPPDATA%\ParkFlow` antes da migração. O seed é idempotente e o repositório preserva estados conhecidos.

## 6. Logging

O arquivo `parkflow.log` registra falhas de inicialização, armazenamento e renderização. Em caso de falha do banco, a camada de apresentação mantém a planta de contingência com todos os boxes bloqueados e desativa operações de gravação.

## 7. Build final Windows

A compilação não faz parte de cada atualização de desenvolvimento. Ao congelar o projeto, execute `build_windows.bat`, que cria `.venv` para o processo de build, instala dependências, executa testes/compileall e chama PyInstaller usando `pyinstaller.spec`. O executável fica em `dist\ParkFlow.exe`, modo janela sem console e com `assets\app.ico`.

Validar no Windows: iniciar pela primeira vez, criar/consultar banco, fechar e reabrir, confirmar banco persistente, ícone, recursos e ausência de terminal. Não foi gerado executável neste ambiente Linux.

## 8. Extensão futura

Para alterar a planta, edite `SPOT_DEFINITIONS`/constantes e rede em `map_definition.py`, incremente `LAYOUT_VERSION`, ajuste `generate_layout_preview.py`, migração, testes de geometria/conectividade, manuais e diagramas. Não altere coordenadas apenas no widget; banco e desenho devem compartilhar a mesma fonte canônica.
