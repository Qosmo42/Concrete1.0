# Plano de testes e resultados — ParkFlow 2.6

## 1. Estratégia

A lógica do domínio, o algoritmo A*, os serviços e a persistência são testados com `pytest`, usando bancos SQLite temporários isolados. Não se depende de cliques para validar o registro do carro, os filtros, os estados e o roteamento. Há também um teste de integração Qt que, quando PySide6 está instalado, abre `QGraphicsView` em modo offscreen, verifica 94 `QGraphicsRectItem` identificados e executa clique em A01.

## 2. Cobertura automatizada

- Cálculo do menor caminho, ausência de rota, desvio de aresta bloqueada e estratégia Dijkstra.
- Conectividade entre os oito acessos/elevadores, 94 origens de vaga e 94 destinos de vaga.
- 94 códigos únicos, boxes dentro do canvas e ausência de sobreposição geométrica.
- Seed idempotente; banco existente não tem seus estados válidos sobrescritos.
- Registro do veículo, persistência após reabertura, encerramento e liberação.
- Rejeição de vaga ocupada/bloqueada e proteção do registro ativo.
- Pesquisa/filtros por estado e código.
- Migração de bancos antigos com categoria, status reservada/desconhecido, dados ausentes ou marcadores de versão incorretos.
- Integridade do SQLite, chaves estrangeiras, recriação da topologia e remoção de bloqueios manuais antigos.
- Planta de contingência gerada sem depender de linhas de banco.

## 3. Casos de teste essenciais

| ID | Caso | Resultado esperado |
|---|---|---|
| CT01 | A* em grafo conhecido | Caminho de menor custo. |
| CT02 | Grafo desconectado | `RouteNotFoundError`. |
| CT03 | Aresta bloqueada com alternativa | Caminho alternativo. |
| CT04 | Caminhos pedestres em ambos sentidos | Rota válida de ida e volta. |
| CT05 | Dijkstra substitui A* | Mesmo custo ótimo. |
| CT06 | Seed primeira execução | 94 vagas, três estados permitidos, sem categoria. |
| CT07 | Registrar carro/reabrir repository | Carro ativo continua salvo e vaga ocupada. |
| CT08 | Encerrar registro | Vínculo ativo removido e vaga liberada. |
| CT09 | Operador altera estado | Mudança persistida; conflito do carro ativo rejeitado. |
| CT10 | Seed sobre banco existente | Estado anterior preservado. |
| CT11 | Registro em vaga ocupada/bloqueada | Operação rejeitada; carro ativo não substituído. |
| CT12 | Opções de origem | 8 referências e 94 vagas, sem corredores genéricos. |
| CT13 | Rota de todos os acessos até vagas | Todas as conexões acessíveis. |
| CT14 | Filtro operador | Pesquisa por código e filtro por estado combinados. |
| CT15 | Estado string do Qt | Normalização e filtro corretos. |
| CT16 | Migração categoria/reservada | Categoria removida; reservado vira bloqueado. |
| CT17 | Geometria nova | Posição canônica e estados existentes preservados. |
| CT18 | Banco sem vagas/arestas | Reconciliação completa com 94 boxes e grafo. |
| CT19 | Marcador de layout atual, dados incompletos | Corrige mesmo com metadado incorreto. |
| CT20 | Estado legado desconhecido | Vaga permanece indisponível como bloqueada. |
| CT21 | Snapshot sem SQLite | 94 vagas aparecem como bloqueadas, somente consulta. |
| CT22 | Schema incompleto da rede | Recria arestas e integridade referencial. |
| CT23 | Todos os pontos de origem | Mesmo componente conectado às 94 vagas. |
| CT24 | Bloqueios administrativos antigos | Migração v10 limpa bloqueios de trechos antigos e atualiza a topologia. |
| CT25 | Inicialização tardia do repositório | Planta canônica é preparada em modo somente consulta antes de abrir SQLite. |
| CT26 | Geometria e conectividade global | 94 boxes não se sobrepõem e as 9.588 rotas entre origens/destinos são encontradas. |
| CT27 | Migração limpa bloqueios administrativos antigos | Bloqueios manuais antigos de trechos não são reaplicados. |
| CT28 | Rota de pedestres bidirecional | A rota pode ser percorrida entre os mesmos pontos em ambos os sentidos. |
| CT29 / QT01 | Cena gráfica real (PySide6) | 94 retângulos identificáveis e A01 clicável. |
| CT30 | Contrato da API de desenho Qt | `QPainterPath.addRoundedRect()` e `QGraphicsScene.addPath()` são usados; a API inexistente não é chamada. |
| CT31 | Repositório com inicialização tardia | A geometria canônica é desenhada antes da primeira consulta SQLite. |
| CT32 | Orientação das fileiras | Somente B/C verticais; A/D/E/F horizontais. |
| CT33 | Elevadores reposicionados | Nós circulares em (230,535)/(1010,535) conectados ao grafo existente. |
| CT34 | Remoção das barras centrais | Barras verticais em x=270 e x=950 ausentes da cena e da prévia. |
| CT35 | Circulação lateral sem ruas extras | Mantém os corredores laterais existentes, sem novos eixos entre baias E/F. |
| CT36 | Remoção das ruas visíveis dos elevadores | Não há segmentos-base desenhados de (180,535) a (230,535) nem de (1060,535) a (1010,535); arestas lógicas continuam no grafo. |
| CT37 | Elementos decorativos não interativos | Corredores, setas, textos, paredes, linhas, fundo e legenda usam `Qt.NoButton` e não são selecionáveis/movíveis. |
| CT38 / QT02 | Clique com reconstrução síncrona da cena | Ao clicar numa vaga, o sinal é emitido uma vez e a cena substituída continua com 94 boxes; o mesmo evento não é encaminhado à classe-base. |
| CT39 / QT03 | Clique em elemento decorativo | Não emite seleção, não remove itens e mantém os 94 boxes visíveis. |
| CT40 / QT04 | Adorno sobreposto a uma vaga | O item decorativo superior bloqueia a vaga que está por baixo; nenhuma seleção é emitida. |
| CT41 / QT05 | Clique no rótulo filho de uma vaga | Resolve apenas pela cadeia de pais e seleciona a vaga correspondente. |
| CT42 | Política nativa de eventos | Todos os itens usam `NoButton` e não possuem flags nativas de seleção/movimento; a view é a única responsável pelo hit-testing. |
| CT43 | Clique decorativo e pan | Clique simples não altera seleção/cena; arraste deliberado continua movendo a visualização sem passar eventos à cena. |
| CT44 | Vários nós consecutivos em linha reta | São agrupados em uma única orientação, sem listar cada nó intermediário. |
| CT45 | Rota com curvas à direita e à esquerda | As instruções indicam cada mudança real de direção na ordem correta. |
| CT46 | Rota real até uma vaga | A última orientação informa diretamente o código da vaga de destino. |
| CT47 | Índice final por instrução | Cada segmento reto gera um nó-alvo; `marker_node_index()` retorna a posição final correspondente a cada etapa concluída. |
| CT48 | Origem já é o destino | Rota sem deslocamento tem zero etapas e marcador no destino. |
| CT49 | Escala física da planta | 29 unidades internas correspondem a 2,50 m; distância negativa é limitada a zero. |
| CT50 | Contrato da interface | O avanço usa `route.step_count` e a distância é apresentada em metros estimados, não em unidades internas. |

A referência física de 2,50 m está dentro da faixa de 2,20–2,70 m indicada para largura efetiva de vaga no Manual Brasileiro de Sinalização de Trânsito (CONTRAN, Volume IV); essa faixa é usada como referência de projeto, não como certificação da geometria do estacionamento.

## 4. Resultado real nesta reconstrução

Ambiente utilizado para esta revisão: container Linux, sem PySide6 instalado. Comandos:

```bash
PYTHONPATH=src python -m pytest -q
PYTHONPATH=src python -m compileall -q src run_parkflow.py
```

Resultado desta revisão: **69 testes passaram e o módulo de renderização Qt foi ignorado**, porque PySide6 não está instalado neste ambiente. Os contratos sem Qt verificam que os eventos de mouse são interceptados no `viewportEvent`, que o hit-testing considera apenas o item visual superior e que o pan manual continua disponível. O novo teste confirma o fechamento da conexão usada pelo repositório após o bloco transacional. A compilação sintática concluiu sem erros.

As três falhas anteriormente observadas na máquina Windows foram endereçadas nesta versão: fechamento das conexões internas do SQLite, clique decorativo sem alteração da cena e preservação do pan manual. Como o teste Qt não pôde ser executado aqui, ainda é necessário confirmar no Windows que todos os testes gráficos passam e que o arquivo SQLite pode ser renomeado após as consultas. O executável PyInstaller não foi gerado nesta atualização; deve ser produzido somente depois da suíte completa passar no Windows.

## 5. Critérios de aceitação manual no Windows

1. Abrir a versão atual e confirmar o rodapé `PARKFLOW · V2.6 · 94 VAGAS`.
2. Ver as fileiras A–F com todos os 94 boxes, códigos e estados.
3. Clicar em uma vaga e confirmar que o código selecionado aparece na interface.
4. Tentar registrar uma vaga ocupada e uma bloqueada; deve aparecer aviso sem alteração de banco.
5. Registrar vaga livre e fechar/reabrir; o carro deve continuar salvo.
6. Escolher cada entrada/saída/elevador e algumas vagas como origem; calcular rotas até o carro ativo.
7. Avançar e reiniciar etapas; o marcador só deve se mover por comando.
8. Clicar em corredores, setas, paredes, linhas, legendas e textos: nenhum deve selecionar ou desaparecer.
9. Clicar em uma decoração que fique visualmente sobre uma vaga: a vaga de baixo não deve ser selecionada.
10. Clicar no código desenhado dentro da própria vaga: deve selecionar a vaga-pai.
11. Arrastar a partir de uma área não selecionável para mover a planta; clique simples não deve iniciar seleção.
12. Testar também o clique nos acessos e nos dois elevadores.
13. Encerrar com confirmação; a vaga é liberada e o botão Encerrar fica desabilitado.
14. Entrar no operador: senha errada mostra aviso e reabre campo; senha admin permite entrada.
15. Pesquisar código e filtrar Livre/Ocupada/Bloqueada; tabela e mapa se mantêm coerentes.
16. Alterar estado de vaga não ativa; o mapa e as barras atualizam sem reiniciar.
17. Confirmar zoom limitado e pan por arraste.

## 6. Riscos e limites

Teste de rota verifica a rede abstrata, não um estacionamento físico. A distância em metros é uma estimativa baseada na largura de referência das vagas; não substitui medição topográfica. A inspeção de layout e interação mouse depende do Qt; precisa de evidência manual na máquina Windows antes da apresentação.
