# Registro de manutenção — ParkFlow

## Tipos de manutenção

- **Corretiva:** corrige defeitos observados, por exemplo a chamada Qt inválida que interrompia a montagem da cena.
- **Adaptativa:** adapta o programa a uma mudança de ambiente/regra, por exemplo a migração do schema antigo para a planta de 94 vagas e os três estados atuais.
- **Perfectiva:** melhora usabilidade, legibilidade e desempenho, por exemplo cena temporária antes da troca, zoom limitado e elementos individuais por vaga.
- **Preventiva:** reduz probabilidade de defeitos futuros, por exemplo teste de conectividade, validação de colisões e reconciliação de banco.

## Atividades que fazem parte desta reconstrução

| Tipo | Atividade | Evidência | Estado |
|---|---|---|---|
| Corretiva | Corrigir uso de método não disponível em `QGraphicsScene`; substituir por QPainterPath/addPath | `map_view.py` e teste de contrato de API | Código atualizado; execução Qt pendente no Windows |
| Corretiva | Corrigir geometria que poderia criar nós duplicados por arredondamento | `map_definition.py`, teste de arestas sem auto-loop | Teste automatizado |
| Adaptativa | Migrar bancos para layout v10, orientações laterais e posições dos elevadores | `database.py`, testes de migração | Teste SQLite automatizado |
| Perfectiva | Usar `QGraphicsRectItem` padrão por vaga e montar a cena em staging | `map_view.py`, `test_qt_map_render.py` | Implementado; Qt pendente no ambiente atual |
| Preventiva | Validar os boxes sem sobreposição e a conectividade das origens/destinos | `validate_layout_geometry`, testes de grafo | Teste automatizado |
| Preventiva | Modo somente consulta quando o banco falha | `read_only_layout_snapshot`, `_refresh_all` | Teste de serviço e inspeção de código |

Nenhuma ocorrência de defeito em estacionamento físico, entrevista ou correção em ambiente Windows é alegada neste registro. A validação gráfica manual continua pendente e deve ser registrada pela equipe quando realizada.

| Corretiva | Impedir que um clique válido seja processado novamente pela cena Qt depois que o slot substitui a cena sincronamente | `map_view.py`, handler `mousePressEvent`; teste de substituição síncrona de cena | Contrato implementado; teste Qt pendente em ambiente com PySide6 |
| Perfectiva | Tornar corredores, setas, rótulos, divisórias e demais adornos transparentes a eventos do mouse; somente vagas e pontos de origem aceitam cliques | `_configure_scene_interaction`, testes de contrato e testes Qt de clique | Implementado; validação gráfica Windows pendente |
| Perfectiva | Remover os pequenos segmentos de rua desenhados entre os corredores laterais e os elevadores sem romper a topologia de pedestres | `map_view.py`, preview SVG/PNG; arestas lógicas `ELEVATOR_*_ACCESS` mantidas | Implementado e coberto por teste de contrato/rota |


## Atualização de identidade visual — versão 2.3

Atividade perfectiva: substituição da marca antiga pela identidade aprovada pelo usuário. A composição horizontal foi preservada em PNG transparente e o símbolo foi isolado para caber no espaço compacto da barra lateral. O mesmo símbolo foi convertido em ICO multirresolução para a janela e para o futuro empacotamento Windows. Nenhuma alteração de regra de negócio ou banco de dados.


## Atualização de navegação — versão 2.4

Atividade perfectiva: simplificação das orientações ao motorista. O roteador agrupa nós consecutivos que mantêm o mesmo vetor de deslocamento e gera instruções apenas nos segmentos retos e nas mudanças de direção, usando “Vire à direita”/“Vire à esquerda” e finalizando com o código da vaga. Os testes CT44–CT46 cobrem agrupamento de trechos, determinação de curvas e indicação do destino. Não houve alteração na geometria ou no banco de dados.


## Atualização de navegação e escala — versão 2.5

Atividade perfectiva: sincronizar o avanço visual com as instruções resumidas. O resultado da rota passou a guardar o índice final de cada segmento de instrução; o botão “Próxima etapa” avança uma instrução completa, e marcador, item destacado e progresso usam a mesma contagem. Também foi documentada uma escala aproximada para mostrar distância em metros: largura transversal média das vagas (29 unidades internas) calibrada para 2,50 m. Foram incluídos os testes CT47–CT50. Não houve alteração da geometria nem do banco de dados.


## Correções de persistência e eventos da planta — versão 2.6

Atividade corretiva: encapsular o uso interno do SQLite em um context manager que sempre fecha a conexão depois de commit ou rollback. O gerenciador nativo de conexão SQLite não fecha o handle automaticamente; no Windows isso pode bloquear renomeações e substituições do arquivo.

Atividade corretiva: interceptar press, move, release e double-click no `viewportEvent` da `QGraphicsView`, antes do despacho interno para `QGraphicsScene`. A view continua resolvendo alvos pelo item superior e mantém pan manual por arraste. Os contratos sem Qt passaram; o módulo de renderização Qt não pôde ser executado neste ambiente por ausência de PySide6 e deve ser revalidado na máquina Windows.
