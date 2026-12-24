# ParkFlow — navegação para encontrar o carro

**Versão do aplicativo:** 2.6  
**Versão da planta/banco:** 10  
**Planta:** 1 piso integrado ao shopping · **Vagas:** 94  
**Tecnologia:** Python 3.11+, PySide6, SQLite, pytest e PyInstaller

O ParkFlow é um aplicativo desktop para registrar em qual vaga o motorista estacionou e orientar o caminho de pedestres de uma entrada/saída, elevador ou outra vaga até o carro registrado. A posição é escolhida manualmente na planta. O programa não usa GPS, sensores, câmeras, localização automática, internet ou serviços externos.

> O projeto está em fase de desenvolvimento acadêmico. O executável final não é gerado a cada atualização; durante o desenvolvimento, o aplicativo deve ser aberto pelo código-fonte.

## 1. Escopo funcional atual

- Registrar uma única vaga de veículo por instalação, somente se estiver livre.
- Selecionar a vaga no mapa ou digitando o código; Enter executa a seleção.
- Persistir o veículo registrado no SQLite entre execuções.
- Escolher a posição inicial entre oito acessos ao shopping/elevadores ou qualquer uma das 94 vagas. Os corredores genéricos não aparecem como origens.
- Calcular uma rota real de pedestres por A*, mostrar distância estimada em metros, calibrada pela largura de referência das vagas, e orientações resumidas por trechos retos e mudanças reais de direção.
- Avançar o marcador somente quando o usuário pressiona “Próxima etapa”; cada avanço leva o marcador ao fim do segmento descrito pela instrução atual, em vez de avançar um nó técnico; ele não representa localização real.
- Encerrar o estacionamento mediante confirmação e liberar a vaga do veículo retirado.
- Consultar as 94 vagas na área do operador; pesquisar por código; filtrar por Livre, Ocupada ou Bloqueada; alterar o estado com validação.
- Mostrar indicadores e barra de ocupação na visão geral e na área do operador.
- Exibir a planta canônica antes de abrir o SQLite; se o banco estiver indisponível, as vagas aparecem bloqueadas e as operações de gravação ficam desabilitadas.

**Não fazem parte do escopo:** procurar vagas disponíveis, categorias de vagas, estado reservado, gestão de trechos pelo operador, múltiplos pisos, múltiplos estacionamentos ativos, GPS, sensores, pagamentos ou sincronização remota.

## 2. Planta atual

A planta é geométrica e original, baseada na referência arquitetônica fornecida para o projeto. Ela representa o estacionamento no mesmo andar do shopping, com fileiras centrais, fileiras laterais, circulação horizontal e lateral, acessos distribuídos e dois elevadores circulares. Os pequenos segmentos de rua visíveis que os ligavam aos corredores foram removidos; a conexão lógica permanece apenas no grafo de pedestres para manter as rotas.

| Fileira | Organização | Quantidade |
|---|---|---:|
| A | Superior, horizontal | 20 |
| B | Ilha central, vertical | 20 |
| C | Ilha central oposta a B, vertical | 20 |
| D | Inferior, horizontal | 20 |
| E | Lateral oeste, horizontal | 7 |
| F | Lateral leste, horizontal | 7 |
| **Total** | | **94** |

Códigos válidos: `A01–A20`, `B01–B20`, `C01–C20`, `D01–D20`, `E01–E07` e `F01–F07`. Estados permitidos: `livre`, `ocupada` e `bloqueada`. Não existem categorias nem vagas reservadas.

A planta gráfica é desenhada por `ParkingMapView` usando `QGraphicsScene` e itens Qt padrão. Cada vaga é um `QGraphicsRectItem` independente com código, estado, tooltip, seleção e metadados. Somente vagas e marcadores dos seis acessos/dois elevadores aceitam cliques; corredores, setas, linhas, paredes, textos, legenda, fundo e outros adornos usam `Qt.NoButton` e não podem ser selecionados ou movidos. O evento dos alvos válidos é consumido antes de chamar a classe-base, evitando que o mesmo clique seja reaplicado à cena recém-substituída pelo slot. A cena nova só substitui a anterior depois de validar que os 94 códigos foram renderizados. A geometria e a rede ficam em `domain/map_definition.py`, separadas do desenho.

Prévia da mesma geometria usada pelo código: `docs/arquitetura/planta-atual.png` e `docs/arquitetura/planta-atual.svg`. Os diagramas UML ficam em `docs/uml/`; a prévia do diagrama de sequência pode ser regenerada por `py -3 scripts/render_sequence_svg.py`.

## Identidade visual

A marca aprovada foi incluída sem fundo: `assets/brand-horizontal.png` conserva a composição completa (símbolo e nome) em PNG transparente; `assets/app.png` usa somente o símbolo, adequado ao espaço compacto de 42 × 42 px da barra lateral, onde o nome “ParkFlow” já aparece ao lado; `assets/app.ico` aplica o mesmo símbolo ao ícone da janela e ao futuro executável. Não é necessária migração do banco de dados para esta atualização.

## 3. Estrutura dos arquivos

```text
ParkFlow/
├── src/parkflow/
│   ├── presentation/       # MainWindow, QGraphicsView, QSS
│   ├── application/        # ParkingService e casos de uso
│   ├── domain/             # entidades, estados, planta e A*
│   ├── infrastructure/    # Repository SQLite, seed e migrações
│   └── main.py             # inicialização e logging
├── tests/                  # domínio, persistência, migração e Qt
├── scripts/                # prévia da planta
├── assets/                 # símbolo do app, marca horizontal e ícone Windows
├── database/               # instruções; banco real fica no perfil do usuário
├── docs/                   # requisitos, UML, arquitetura e manuais
├── run_parkflow.py
├── requirements.txt
├── pyinstaller.spec
├── build_windows.bat
└── README.md
```

## 4. Configuração e execução pelo código-fonte (Windows)

Pré-requisito: Python 3.11 ou superior instalado e disponível pelo comando `py -3`.

**Primeira configuração ou atualização com dependências alteradas:** abra `cmd` na pasta `ParkFlow` e execute:

```bat
py -3 -m pip install --user -r requirements.txt
```

**Abrir o aplicativo:**

```bat
py -3 run_parkflow.py
```

Não é necessário criar `.venv` para o fluxo de desenvolvimento combinado. As bibliotecas são instaladas no Python do usuário e ficam fora da pasta do projeto. Portanto, a pasta antiga pode ser substituída sem reinstalar tudo; em atualizações futuras, repetir a instalação acima permite ao pip conferir as dependências.

**Executar os testes:**

```bat
py -3 -m pytest -q
```

**Verificar sintaxe:**

```bat
py -3 -m compileall -q src run_parkflow.py
```

`tests/test_qt_map_render.py` executa o teste real da cena gráfica quando PySide6 está instalado; sem PySide6, esse módulo é marcado como skipped. Os testes de domínio, grafo e SQLite não precisam abrir a interface.

## 5. Banco de dados e cópias de segurança

O arquivo real fica fora da pasta de código:

- Windows: `%LOCALAPPDATA%\ParkFlow\parkflow.db`
- Log: `%LOCALAPPDATA%\ParkFlow\parkflow.log`

Antes de atualizar a geometria, faça uma cópia do diretório `%LOCALAPPDATA%\ParkFlow`. A migração v10:

- reconcilia os 94 códigos e as coordenadas canônicas;
- cria vagas que estiverem ausentes;
- preserva estados válidos e o registro ativo do veículo;
- converte estado legado `reservada`, `indisponivel` ou desconhecido em `bloqueada` (não libera a vaga);
- remove a antiga coluna de categoria e colunas de circulação veicular;
- recria a rede de pedestres da planta nova;
- limpa bloqueios manuais antigos de trechos, pois a gestão de trechos foi removida do produto.

A inicialização é transacional. Uma falha provoca rollback; não se apaga um banco para forçar a atualização. O código pode ser atualizado sem remover o banco. Em caso de mensagem de erro, consulte `parkflow.log` e envie esse arquivo para diagnóstico.

## 6. Arquitetura e padrões

- **Apresentação:** `MainWindow` e `ParkingMapView`; não executam SQL.
- **Aplicação:** `ParkingService`; coordena registro, encerramento, mudança de estado, pesquisa e rota.
- **Domínio:** `ParkingSpot`, `SpotStatus`, nós/arestas/resultado e `RouteGraph`.
- **Infraestrutura:** `ParkingRepository`; isola as instruções SQLite e migrações. Cada operação interna fecha a conexão após commit/rollback para não manter o arquivo bloqueado no Windows.
- **Repository:** o serviço acessa o banco pelo repositório.
- **Strategy:** `RouteStrategy` permite trocar A* por Dijkstra sem modificar o serviço central. A* é o padrão porque a planta tem coordenadas e a distância euclidiana é admissível para os custos definidos.

Detalhes: `docs/arquitetura/arquitetura.md`.

## 7. Testes e validação

O conjunto automatizado cobre cálculo de caminho, desconexão, aresta bloqueada, conectividade de todas as origens, geometria sem sobreposição, 94 vagas, registro/encerramento, estados, filtros, migração e integridade referencial. Resultados reais da execução local estão em `docs/testes/plano-e-resultados.md`.

A validação da janela PySide6 e da interação visual real no Windows ainda precisa ser executada em uma máquina com as dependências instaladas. A política de hit-testing tem testes puros sem Qt, mas os testes de integração `QTest` são marcados como skipped neste ambiente, pois PySide6 não está instalado. Não se deve dizer que os testes gráficos passaram antes de executá-los.

## 8. Executável final (somente quando o projeto estiver concluído)

O executável não faz parte do fluxo de cada atualização. Quando a equipe decidir congelar o projeto, pode executar `build_windows.bat` no Windows. O script cria um ambiente de build isolado, instala requirements, executa testes, compila a sintaxe e gera `dist\ParkFlow.exe` em modo janela, com o ícone incluído.

Ainda será necessário testar no Windows a primeira abertura, a persistência após reabertura, os caminhos dos assets, o ícone e a ausência de janela de terminal. O banco de dados deve continuar em `%LOCALAPPDATA%\ParkFlow`, fora do executável.

## 9. Limites conhecidos

- A origem é escolhida manualmente; o marcador de progresso avança por comando do usuário.
- Distâncias são estimativas em metros: a escala adota 2,50 m para a largura transversal média de 29 unidades internas de vaga (28 u nas vagas B/C e 30 u nas demais). A largura de 2,50 m é uma referência adotada dentro da faixa de 2,20 m a 2,70 m do [Manual Brasileiro de Sinalização de Trânsito — CONTRAN, Volume IV](https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/manual_vol_iv_2-1.pdf/%40%40download/file). Como a planta é esquemática, o valor é aproximado, não uma medição topográfica.
- A senha `admin` é fixa e serve apenas como barreira básica para apresentação acadêmica; não é autenticação adequada para uso comercial.
- A rede representa caminhos de pedestres. Não há navegação veicular.
- A renderização Qt precisa de validação visual na máquina Windows de desenvolvimento; o ambiente onde este pacote foi reconstruído não possui PySide6 instalado.

## 10. Documentação acadêmica

Consulte `docs/` para plano de gerenciamento, Kanban, guia Git, requisitos, matriz de rastreabilidade, diagramas UML, arquitetura, plano e resultados de teste, registros de mudança/manutenção, manuais, relatório final e roteiro de apresentação.

## Ajustes recentes da interface (2.2)

- Removidos os pequenos segmentos de rua desenhados entre os corredores laterais e os elevadores. A ligação lógica permanece no grafo de pedestres, sem uma rua visível adicional.
- Todos os itens gráficos — inclusive vagas e referências — têm a interação nativa do Qt desativada (`NoButton`, sem seleção/movimento). A `ParkingMapView` faz hit-testing manual e emite seleção somente para vagas, entradas, saídas e elevadores.
- O hit-testing considera apenas o item visual superior e sua própria cadeia de pais. Um texto, seta, corredor ou outro adorno sobre uma vaga bloqueia a seleção subjacente em vez de tornar a vaga clicável indiretamente.
- Todos os eventos de mouse são consumidos pela view; não são encaminhados ao `QGraphicsScene` nem à classe-base. Clique simples em elementos decorativos é inerte. Arraste deliberado a partir do fundo continua permitindo pan por um manipulador manual; roda do mouse continua controlando zoom.
- O clique válido é consumido antes da emissão do sinal, evitando que a atualização síncrona da cena processe novamente o mesmo evento.

