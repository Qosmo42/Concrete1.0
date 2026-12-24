# Plano de gerenciamento do projeto — ParkFlow 2.2

**Equipe:** dois integrantes com conhecimento básico de Python.  
**Apresentação de referência:** 13/11/2026.  
**Método:** Kanban.

## 1. Objetivo

Construir um aplicativo desktop de um piso que permita registrar a vaga do veículo e calcular o caminho de pedestres de uma origem escolhida manualmente até o carro. O projeto acadêmico também demonstra camadas, persistência local, algoritmo de caminho mínimo, padrões de projeto, testes automatizados, documentação e controle de versão.

## 2. Escopo

**Incluído:** app PySide6 em português; planta original integrada ao shopping, 94 vagas individuais e oito referências de acesso/elevadores; estados livre/ocupada/bloqueada; seleção manual de origem entre acessos/elevadores e vagas; registro persistente do veículo; rotas de pedestres por A*; avanço de etapas controlado pelo motorista; área de operador com senha de demonstração, métricas, pesquisa/filtros e mudança de estado; SQLite e migração; testes e documentos acadêmicos.

**Fora de escopo:** encontrar vagas disponíveis; categorias ou vagas reservadas; GPS/localização automática; sensores/câmeras/reconhecimento de placa; múltiplos pisos ou estacionamentos ativos; navegação veicular; gestão de trechos pelo operador; integração real com o shopping; login/identidade; pagamentos, reservas reais, mapas de terceiros, nuvem e serviços externos.

## 3. Stakeholders

- Motorista (usuário principal).
- Operador (consulta e atualização de estados).
- Professor e avaliadores (verificam artefatos, rastreabilidade e demonstração).
- Equipe de dois estudantes (implementação, testes, integração, documentação e apresentação).

## 4. Responsabilidades sugeridas

| Papel | Responsabilidade sugerida |
|---|---|
| Integrante A | domínio, grafos/A*, repositório SQLite, migração, testes de integração |
| Integrante B | widgets Qt, QGraphicsScene, tema QSS, manuais e roteiro |
| Ambos | revisão, integração, testes no Windows, Git, ensaio e entrega |

A equipe deve atualizar a tabela conforme a divisão que realmente adotar.

## 5. Cronograma reverso de referência

| Período de referência | Marco | Critério de saída |
|---|---|---|
| 24–26 out. | escopo, arquitetura, schema e geometria | 94 vagas canônicas e nós/arestas conectados |
| 27–30 out. | domínio e SQLite | registro persistente, migração e testes básicos |
| 31 out.–3 nov. | mapa e fluxo de encontrar carro | seleção, A*, instruções e progresso |
| 4–6 nov. | operador e refinamento de interface | senha, filtros, estado, indicadores |
| 7–9 nov. | regressão, rastreabilidade e documentos | testes e documentação consistentes |
| 10–11 nov. | validação Windows e build | GUI, persistência, ícone, sem console |
| 12 nov. | ensaio e congelamento | demonstração completa e backup |
| 13 nov. | apresentação | aplicação e documentação prontas |

É um cronograma estimado, não um histórico do que foi executado.

## 6. Estimativa de esforço e custos

Estimativa inicial: 35–55 horas somadas da equipe. Python, SQLite, PySide6, pytest, PyInstaller e Git são ferramentas disponíveis sem custo de licença para o uso acadêmico planejado. Não há custo previsto com nuvem, sensores ou serviços externos. Registrar horas e custos efetivos durante o trabalho.

## 7. Recursos

Computadores Windows para validação final, Python 3.11+, PySide6, SQLite, pytest, PyInstaller, Git e editor de código. O ambiente de reconstrução pode não oferecer instalação de PySide6; nesse caso a equipe deve executar os testes Qt na máquina Windows.

## 8. Riscos e respostas

| Risco | Probabilidade | Impacto | Mitigação |
|---|---|---|---|
| Atraso | Média | Alto | Priorizar registrar/encontrar carro antes de polimento cosmético. |
| Escopo excessivo | Alta | Alto | Manter busca de vaga, categorias, GPS e outros pisos fora do escopo. |
| Falha de renderização da planta | Média | Alto | Teste de cena Qt com 94 itens, assert antes de trocar cena e inspeção Windows. |
| Erro no grafo | Média | Alto | Testar conectividade de 102 origens para todas as vagas e caminho desconectado. |
| Corrupção/perda do banco | Baixa–média | Alto | Transações, testes temporários, backup antes da migração. |
| Falha no empacotamento | Média | Alto | Reservar etapa de build; manter requirements e spec; testar no Windows. |
| Perda de código | Média | Alto | Git com commits pequenos e backup remoto real criado pela equipe. |
| Dependência indisponível | Média | Médio | Instalar requirements antes da apresentação; guardar versão e instruções. |
| Distância interpretada como real | Média | Médio | Exibir metros estimados com escala documentada (2,50 m por 29 unidades internas) e explicar que não é medição topográfica. |

## 9. Critérios de sucesso

1. 94 vagas desenhadas como itens individuais e selecionáveis.
2. Todas as origens válidas conectadas à rede de pedestres.
3. Registro do veículo sobrevive à reinicialização e encerramento libera a vaga.
4. Operador muda estados sem violar a vaga ativa.
5. Banco e migração preservam dados válidos.
6. Testes, matriz, documentos e código concordam.
7. GUI e EXE são validados no Windows antes da apresentação.

## 10. Controle de mudanças

Solicitações devem identificar benefício e requisito afetado. A análise de impacto lista arquivos de domínio, UI, persistência, testes, manuais, UML e risco de migração. Alterações de geometria incrementam `LAYOUT_VERSION` e exigem atualizar o preview, grafo, conectividade e casos de migração. Alterações de estado exigem atualizar enum, schema, filtros, legenda e testes.
