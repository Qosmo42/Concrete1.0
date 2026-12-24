# Especificação de requisitos — ParkFlow 2.2

**Escopo consolidado:** registrar a vaga do próprio veículo e calcular o caminho de pedestres de volta ao carro.  
**Planta:** um piso integrado ao shopping, 94 vagas e oito referências de acesso.

## 1. Objetivo

O ParkFlow é um aplicativo desktop para o motorista registrar onde estacionou e encontrar o caminho até seu veículo. A origem é escolhida manualmente entre acessos/saídas do shopping, elevadores e vagas. O operador tem uma área para acompanhar ocupação, pesquisar vagas e alterar seus estados. O aplicativo não usa GPS, sensores, câmeras, serviços externos ou localização automática.

## 2. Levantamento e validação

Os requisitos foram consolidados a partir da especificação escrita e das alterações solicitadas pelo responsável pelo projeto ao longo da conversa. Não foram realizadas entrevistas reais, observações em shopping ou testes em estacionamento físico. A planta é uma interpretação acadêmica original da referência visual fornecida. Os cenários de demonstração são cenários planejados, não relatos de pesquisa de campo.

A validação inclui testes unitários e de integração em SQLite temporário. A interação gráfica e o empacotamento precisam ser verificados no Windows; a ausência de PySide6 no ambiente de reconstrução impede declarar a validação visual como concluída.

## 3. Atores

- **Motorista:** seleciona a vaga onde estacionou, registra o veículo, escolhe a origem e percorre as instruções até o carro; encerra o registro após retirar o veículo.
- **Operador:** entra com a senha de demonstração, pesquisa vagas, filtra por estado, consulta métricas e altera estados com validação.

## 4. Requisitos funcionais

| ID | Requisito | Critério verificável |
|---|---|---|
| RF01 | Abrir em janela desktop na visão geral do motorista. | Janela mostra resumo de ocupação e acesso ao fluxo principal. |
| RF02 | Exibir planta navegável de um piso. | A planta contém 94 boxes, corredores e referências. |
| RF03 | Exibir código e estado de cada vaga. | Cada box mostra código, cor e símbolo/estado. |
| RF04 | Selecionar vaga pelo clique no mapa. | O código clicado é propagado para os controles da tela. |
| RF05 | Selecionar vaga pelo campo de código. | Código válido seleciona a vaga; código inválido exibe feedback. |
| RF06 | Aceitar Enter no campo de código. | Enter executa a mesma ação do botão “Selecionar código”. |
| RF07 | Registrar o próprio veículo em vaga livre com confirmação. | Vaga livre passa a ocupada e vínculo ativo é criado. |
| RF08 | Impedir registro em vaga ocupada ou bloqueada. | Mensagem de aviso é exibida e nenhum registro é criado/substituído. |
| RF09 | Manter no máximo um veículo registrado por instalação. | Novo registro é recusado enquanto existir estacionamento ativo. |
| RF10 | Persistir o registro após fechar e reabrir o aplicativo. | O repositório reaberto recupera o código ativo. |
| RF11 | Escolher posição inicial em entrada/saída ou elevador. | As oito referências estão disponíveis no seletor. |
| RF12 | Permitir qualquer vaga como posição inicial. | As 94 vagas aparecem como opções do seletor. |
| RF13 | Não oferecer corredores genéricos como origem. | O seletor contém somente acessos/elevadores e vagas. |
| RF14 | Validar que a origem está conectada à rede. | Origem inexistente ou desconectada gera mensagem clara. |
| RF15 | Calcular rota de pedestres até a vaga registrada. | A rota inicia na origem selecionada e termina em `S_<código ativo>`. |
| RF16 | Exibir distância e instruções sequenciais. | Distância é a soma dos custos das arestas da rota. |
| RF17 | Avançar marcador uma etapa por vez. | Marcador só muda após comando “Próxima etapa”. |
| RF18 | Reiniciar a navegação. | O percurso retorna ao passo inicial e as instruções são atualizadas. |
| RF19 | Encerrar estacionamento mediante confirmação. | Após confirmar retirada, o vínculo ativo é removido e a vaga fica livre. |
| RF20 | Habilitar/desabilitar botões conforme o registro ativo. | Sem registro, “Encerrar” fica apagado; com registro, fica ativo; “Registrar” segue regra inversa. |
| RF21 | Apresentar contagem de vagas por estado e ocupação geral. | Indicadores e barras refletem o estado persistido das 94 vagas. |
| RF22 | Exibir barra de ocupação na visão geral e no operador. | Ambas usam o mesmo cálculo `ocupadas/total`. |
| RF23 | Pesquisar por código e filtrar por estado no operador. | Filtro Livre/Ocupada/Bloqueada pode ser combinado com texto do código. |
| RF24 | Exigir senha para abrir a área do operador. | Senha `admin` abre; senha errada mostra aviso e solicita novamente; cancelar impede o acesso. |
| RF25 | Alterar estado de vaga com validação e persistência. | Alteração confirmada é salva e reflete na planta/tabela/indicadores. |
| RF26 | Proteger a vaga do veículo ativo contra mudança incompatível. | Operador não pode alterar a vaga ativa para livre/bloqueada. |
| RF27 | Aplicar limites de zoom e permitir pan. | Zoom não sai do intervalo mínimo/máximo; arraste move a planta. |
| RF28 | Criar a planta de 94 vagas em banco novo e reconciliar banco legado. | Todos os códigos e arestas esperados existem após inicialização. |
| RF29 | Desenhar os 94 boxes independentemente da consulta ao banco. | A geometria aparece mesmo em modo somente consulta; estados sem confirmação são bloqueados. |
| RF30 | Apresentar erros em português e registrar detalhes técnicos. | Erro compreensível na interface e traceback em `parkflow.log`. |

## 5. Requisitos não funcionais

| ID | Requisito | Método de verificação |
|---|---|---|
| RNF01 | Fluxo principal acessível a partir da visão geral. | Inspeção manual das telas. |
| RNF02 | Rota de 94 vagas deve ser calculada em até 1 s em equipamento compatível. | Medir várias origens/destinos no Windows e registrar configuração. |
| RNF03 | Estado e registro do carro persistem entre execuções. | Testes SQLite em arquivo temporário e teste manual. |
| RNF04 | Apenas estados válidos são aceitos. | Enum, CHECK constraint e testes. |
| RNF05 | Apresentação, aplicação, domínio e persistência são separados. | Revisão de imports e dependências. |
| RNF06 | Lógica central testável sem abrir interface. | `pytest` em domínio/SQLite. |
| RNF07 | Execução e build Windows documentados. | Seguir README e script. |
| RNF08 | Estado não é comunicado somente por cor. | Inspeção de código, legenda, tooltip e tabela. |
| RNF09 | Falhas de gravação não deixam banco parcialmente atualizado. | Transações e testes de migração/integração. |
| RNF10 | Fluxos centrais funcionam offline. | Execução sem conexão com a internet. |
| RNF11 | Janela pode ser redimensionada. | Inspeção em resoluções diferentes. |
| RNF12 | Interface usa padrão visual consistente. | Inspeção visual das três áreas. |
| RNF13 | Planta não pode ficar parcialmente desenhada se a criação de item falhar. | Cena temporária validada antes da troca; teste Qt quando disponível. |

## 6. Regras de negócio

1. Existe no máximo um registro ativo por instalação.
2. Somente uma vaga livre pode receber o registro do veículo.
3. Registrar muda a vaga para ocupada; encerrar após confirmação da retirada libera a vaga.
4. A vaga com o veículo ativo não pode ser liberada nem bloqueada pelo operador.
5. Estados permitidos são somente livre, ocupada e bloqueada; não há categorias nem estado reservado.
6. A origem da rota é manual e precisa pertencer à rede de pedestres.
7. Todas as 94 vagas podem ser origem e destino de uma rota de pedestres.
8. O progresso do marcador é controlado pelo usuário; não simula GPS.
9. A distância é exibida em metros estimados, usando 2,50 m para 29 unidades internas (largura transversal média de vaga); não representa medição topográfica.
10. A área do operador usa senha fixa `admin`, adequada somente à demonstração acadêmica.
11. Não existe gestão de trechos pelo operador.
12. A migração nunca transforma estado legado desconhecido/reservado em livre.

## 7. Casos de uso

- **UC01 — Consultar visão geral.**
- **UC02 — Selecionar vaga por mapa/código.**
- **UC03 — Registrar veículo.**
- **UC04 — Encontrar meu carro (origem, rota e instruções).**
- **UC05 — Avançar/reiniciar percurso.**
- **UC06 — Encerrar estacionamento.**
- **UC07 — Entrar na área do operador.**
- **UC08 — Pesquisar e filtrar vagas.**
- **UC09 — Alterar estado de vaga.**
- **UC10 — Consultar indicadores de ocupação.**
