# Kanban e backlog — ParkFlow 2.2

O Kanban utiliza as colunas exigidas: `Backlog`, `A Fazer`, `Em Andamento`, `Em Revisão` e `Concluído`. A tabela inicial abaixo é um quadro-modelo para a equipe preencher conforme o trabalho real; não representa histórico automático de tarefas.

| Backlog | A Fazer | Em Andamento | Em Revisão | Concluído nesta base de código |
|---|---|---|---|---|
| Ajustes adicionais após validação de usuário | Validação visual Qt no Windows; build final no Windows | — | Revisão da cena Qt e dos documentos | Domínio e SQLite; 94 vagas; rede de pedestres; registro/retorno do carro; operador; testes de domínio/persistência |

## Backlog priorizado

| Prioridade | ID | Tarefa | Responsável sugerido | Critério de pronto |
|---|---|---|---|---|
| P0 | PF-01 | Fechar modelo de domínio e estados | Integrante A | Somente Livre/Ocupada/Bloqueada; sem categorias/reserva |
| P0 | PF-02 | Geometria 94 vagas e grafo de pedestres | Integrante A | 94 boxes sem sobreposição, conectividade e preview alinhados |
| P0 | PF-03 | Renderização Qt e interação de mapa | Integrante B | 94 itens Qt reais e seleção de código no Windows |
| P0 | PF-04 | Persistência e migração SQLite | Integrante A | Registro ativo e estados preservados em migração de teste |
| P0 | PF-05 | Registrar e encontrar meu carro | Ambos | Registro, origem, rota, instruções e encerramento demonstráveis |
| P1 | PF-06 | Área do operador | Ambos | Senha, filtros combinados, alteração de estado e indicadores |
| P1 | PF-07 | Testes de regressão e rastreabilidade | Integrante A | Testes atuais, IDs e documentos consistentes |
| P1 | PF-08 | Documentação acadêmica | Integrante B | Plano, requisitos, UML, manuais e relatório alinhados ao código |
| P1 | PF-09 | Validação gráfica Windows | Ambos | Clique, zoom, redimensionamento, mensagens e navegação verificados |
| P2 | PF-10 | Executável e ensaio de apresentação | Ambos | EXE sem console, banco persistente, ícone e demo testados |

## Divisão sugerida para dois integrantes

- **Integrante A:** domínio, roteamento, SQLite, migração, testes e análise de falhas.
- **Integrante B:** layout de telas, tema QSS, mapa Qt, manuais e diagramação dos documentos.
- **Ambos:** revisão cruzada, integração, teste de aceitação no Windows, Git e apresentação.

A equipe deve registrar a distribuição efetiva e alterar o quadro conforme a realidade.

## Definição de pronto (DoD)

Uma tarefa só deve passar para `Concluído` quando: (1) código integrado na branch principal; (2) teste pertinente executado; (3) documentação/rastreabilidade atualizada; (4) revisão por colega quando possível; (5) dados existentes preservados; e (6) comportamento demonstrável. Se a validação ainda depende do Windows, não marcar como concluída.

## Limite de trabalho em andamento

Recomendação: no máximo uma tarefa grande por integrante em `Em Andamento`, para reduzir conflitos entre geometria, interface e migração.
