# Relatório técnico final — ParkFlow 2.6

## 1. Resumo

O ParkFlow é uma aplicação desktop acadêmica para registrar a vaga onde o motorista estacionou e encontrar o caminho de pedestres até o veículo. A origem é escolhida manualmente na planta. A aplicação é offline e utiliza dados locais SQLite.

## 2. Escopo implementado na base atual

- Tela de visão geral com contagens e barra de ocupação.
- Tela Encontrar meu carro com mapa, seleção por clique/código, registro, rota, instruções, avanço e encerramento.
- Planta original integrada ao shopping: 94 vagas em seis fileiras (A/D/E/F horizontais e B/C verticais), oito referências de acesso/elevador e rede de caminhos de pedestres.
- Operador com senha acadêmica, filtros por estado/código, indicadores e alteração validada de estados.
- Persistência local, inicialização idempotente e migração de schema/topologia legada.
- Arquitetura em camadas, Repository para SQLite e Strategy para o algoritmo de rota.

Busca de vagas disponíveis, categorias, estado reservado e gestão administrativa de trechos foram retirados do escopo.

## 3. Decisões técnicas

A geometria é a fonte canônica compartilhada por domínio, banco, prévia SVG e camada Qt. Cada vaga é um item gráfico independente (`QGraphicsRectItem`) com metadados e clique. A cena é montada numa estrutura temporária e só substitui a cena atual depois de confirmar os 94 códigos. O grafo conecta todas as origens permitidas às 94 vagas; A* usa heurística euclidiana admissível e Dijkstra existe como alternativa Strategy.

## 4. Persistência e consistência

SQLite fica no perfil do usuário. O banco contém spots, route_edges, active_parking e app_meta. A migração v10 preserva estados válidos e o veículo ativo, converte estados antigos reservados/desconhecidos em bloqueados, remove categoria e reconstrói as coordenadas e a rede. A inicialização usa transação para evitar estado parcial.

## 5. Testes executados

No ambiente atual, `PYTHONPATH=src pytest -q` executou **56 testes aprovados**; o módulo de teste Qt foi ignorado porque PySide6 não está instalado. Os novos testes verificam que todos os itens têm a interação Qt nativa desativada, que somente o item visual superior pode resolver para uma vaga/referência e que uma decoração sobreposta bloqueia a vaga que está atrás. O pan é manual e os handlers não delegam eventos à cena ou à classe-base. `python -m compileall -q src run_parkflow.py scripts` terminou sem erros. A suíte verifica domínio, grafo, conectividade das 102 origens, 94 destinos, geometria, orientação das baias, posicionamento dos elevadores, migração v9→v10, persistência, filtros, conexões lógicas dos elevadores e contratos de interação da cena.

A interface não foi aberta neste ambiente e o executável não foi gerado. A validação visual e o build Windows ainda devem ser executados e registrados pela equipe. Não se considera o item de renderização Qt validado apenas pelo teste de domínio.

A navegação avança por segmentos completos associados às instruções: `instruction_targets` aponta para o nó final de cada instrução, e o marcador e a barra de progresso usam a mesma contagem.

## 6. Limitações

A origem é manual e o marcador avança por comando; não existe GPS. Distâncias são exibidas como estimativas em metros, usando 2,50 m para a largura transversal média de 29 unidades internas das vagas; a geometria continua esquemática e não constitui levantamento topográfico. A senha fixa `admin` é apenas uma barreira para a apresentação. A rede não se comunica com sensores ou sistemas reais de um shopping.

## 7. Próximas validações

1. Abrir o aplicativo na máquina Windows com requirements instalados.
2. Confirmar visualmente os 94 boxes e clicar em vagas nas seis fileiras.
3. Testar cada origem, rotas até diferentes vagas e avanço.
4. Testar registro, reabertura, encerramento e migração numa cópia do banco.
5. Testar senha, filtros, alteração de estado e conflito da vaga ativa.
6. Gerar o `.exe` somente após congelar o escopo e validar persistência, ícone e ausência de console.

## 8. Conclusão

A base de domínio e persistência está testada e documentada. A planta foi reconstruída, a API de cena corrigida e a abertura da interface desacoplada da inicialização imediata do SQLite, mas a confirmação final da renderização Qt depende da execução em um ambiente com PySide6 no Windows. A equipe deve completar essa validação antes de declarar o aplicativo pronto para distribuição.
