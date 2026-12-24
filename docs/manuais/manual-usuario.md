# Manual do usuário — ParkFlow 2.6

## 1. Iniciar

Instale Python 3.11+ e, na primeira configuração, abra o terminal na pasta `ParkFlow` e execute:

```bat
py -3 -m pip install --user -r requirements.txt
```

Para abrir o aplicativo pelo código-fonte:

```bat
py -3 run_parkflow.py
```

## 2. Visão geral

A página inicial apresenta o total de vagas, livres, ocupadas e indisponíveis, além da barra de ocupação geral. O botão principal abre `Encontrar meu carro`.

O menu lateral contém Visão geral, Encontrar meu carro e Área do operador. A planta é mostrada diretamente nas páginas do motorista e do operador, por isso não há uma aba separada chamada Planta.

## 3. Registrar onde estacionou

1. Abra `🚗 Encontrar meu carro`.
2. Clique numa vaga livre da planta ou digite o código (ex.: A04) e pressione Enter ou `Selecionar código`.
3. Confirme o registro quando solicitado.
4. A vaga passa a ocupada e o programa informa que o veículo está registrado.

Não é permitido registrar vaga ocupada ou bloqueada. Uma janela de aviso informa o motivo e o registro existente não é substituído. Só pode existir um veículo registrado por instalação.

## 4. Encontrar o veículo

1. No seletor `Sua posição inicial`, escolha uma entrada/saída do shopping, um dos elevadores ou qualquer vaga.
2. Pressione `Traçar rota até meu carro`.
3. Consulte a distância estimada em metros e as instruções resumidas. Elas agrupam os trechos retos e indicam somente as mudanças de direção até a vaga.
4. Pressione `Próxima etapa` para concluir o trecho inteiro descrito pela instrução atual; a bolinha avança até o ponto final desse trecho, e o destaque da lista acompanha o marcador.
5. Use `Reiniciar` para voltar ao começo do percurso.

O marcador acompanha as etapas selecionadas pelo usuário; ele não acompanha localização real. A distância é estimada em metros usando uma escala de referência: 29 unidades internas (largura transversal média das vagas) equivalem a 2,50 m. A largura de referência de 2,50 m está dentro da faixa de 2,20 m a 2,70 m do manual do CONTRAN para largura efetiva de vaga. Como a planta é esquemática, trate o valor como aproximação.

## 5. Encerrar estacionamento

Quando retirar o carro, pressione `Encerrar estacionamento` e confirme. A vaga será liberada. Se não existir veículo registrado, o botão fica desabilitado.

## 6. Área do operador

1. Selecione `🔐 Área do operador`.
2. Digite a senha de demonstração `admin`.
3. Se errar, aparece um aviso e o campo de senha é solicitado novamente; é possível cancelar.
4. Use pesquisa de código e filtro `Todos os estados`, `Livre`, `Ocupada` ou `Bloqueada`.
5. Selecione a vaga e escolha o novo estado; confirme a alteração.

A vaga que contém o veículo ativo não pode ser liberada ou bloqueada pelo operador antes de encerrar o registro. A área do operador não possui ferramentas para editar corredores/trechos.

## 7. Legenda e planta

- Verde: Livre (`L`).
- Vermelho: Ocupada (`O`).
- Cinza: Bloqueada (`B`).
- Círculo azul: elevador (um na área inferior da ilha central, à esquerda e outro à direita).
- Marcadores verdes circulares: entrada/saída de pedestres do shopping.
- Linha ciano: rota calculada.

A planta contém 94 vagas nas fileiras A, B, C, D, E e F. Somente as fileiras centrais B/C têm boxes verticais; A/D e as laterais E/F têm boxes horizontais.

## 8. Zoom e movimentação

Use a roda do mouse para aproximar ou afastar a planta dentro dos limites. Arraste para mover o mapa. O controle de zoom é o mesmo nas visualizações do motorista e operador.

## 9. Dados e suporte

O banco fica em `%LOCALAPPDATA%\ParkFlow\parkflow.db`; o log fica em `%LOCALAPPDATA%\ParkFlow\parkflow.log`. Ao receber atualização, substitua a pasta de código, mas preserve essa pasta de dados. Faça cópia de segurança antes de uma atualização estrutural. Se o banco estiver indisponível, a planta aparece em modo somente consulta e ações de gravação ficam desativadas.


## 8. Interação com a planta

Somente vagas, entradas, saídas e elevadores são pontos selecionáveis. Corredores, setas, paredes, linhas, textos, legenda e fundo são elementos visuais: clicar neles não seleciona nada nem altera a planta. Para mover a visualização, clique e arraste a partir de uma área que não seja uma vaga ou um marcador de acesso; use a roda do mouse para aproximar/afastar dentro dos limites.
