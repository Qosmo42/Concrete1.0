# Checklist dos entregáveis acadêmicos — ParkFlow 2.2

| Entregável | Arquivos | Situação nesta entrega |
|---|---|---|
| Código-fonte | `src/parkflow/`, `run_parkflow.py` | Incluído; sintaxe validada |
| Repositório Git e orientações | `.gitignore`, `docs/planejamento/guia-git.md` | Orientações incluídas; estudantes devem criar remoto/commits/branches reais |
| Plano de gerenciamento | `docs/planejamento/plano-gerenciamento.md` | Incluído |
| Kanban/backlog | `docs/planejamento/kanban-e-backlog.md` | Incluído como quadro-modelo, equipe deve manter estados reais |
| Requisitos funcionais e não funcionais | `docs/requisitos/requisitos.md` | 30 RF e 13 RNF |
| Matriz de rastreabilidade | `docs/requisitos/matriz-rastreabilidade.md` | Requisitos, UCs, componentes, testes e aceite manual |
| UML — casos de uso | `docs/uml/casos-de-uso.puml/.dot/.png` | Incluído |
| UML — classes | `docs/uml/classes.puml/.dot/.png` | Incluído; Repository e Strategy representados |
| UML — sequência | `docs/uml/sequencia-encontrar-carro.puml/.dot/.png` | Incluído |
| UML — atividades | `docs/uml/atividades-encontrar-carro.puml/.dot/.png` | Incluído |
| Arquitetura | `docs/arquitetura/arquitetura.md` | Atualizada para geometria v10 e cena Qt |
| Decisão da planta | `docs/arquitetura/decisao-planta.md`, `planta-atual.svg/.png` | Fonte editável e prévia da geometria canônica |
| Plano e resultados de testes | `docs/testes/plano-e-resultados.md`, `tests/` | 43 passaram; teste Qt ignorado sem PySide6 no ambiente |
| Mudanças e manutenção | `docs/manutencao/` | Atividades e impactos documentados sem inventar commits |
| Manual do usuário | `docs/manuais/manual-usuario.md` | Incluído |
| Manual técnico | `docs/manuais/manual-tecnico.md` | Incluído |
| README | `README.md` | Incluído com execução e persistência |
| Relatório técnico final | `docs/relatorio/relatorio-tecnico-final.md` | Incluído, limitações explicitadas |
| Roteiro de apresentação | `docs/relatorio/roteiro-apresentacao.md` | Incluído |
| Requirements | `requirements.txt` | Incluído |
| Spec e script de build Windows | `pyinstaller.spec`, `build_windows.bat` | Incluídos, ainda não executados neste ambiente |
| Ícone | `assets/app.ico`, `assets/app.png` | Incluídos |
| Executável validado | `dist/ParkFlow.exe` | Não gerado; fica para o congelamento final no Windows |

## Pendências antes de declarar a entrega final

1. Abrir a interface no Windows e confirmar visualmente os 94 boxes e o clique individual.
2. Executar o teste Qt `QT01` com PySide6 instalado.
3. Testar na máquina Windows a persistência e a migração usando cópia de segurança do banco.
4. Gerar/testar EXE somente ao terminar o desenvolvimento.
5. A equipe deve criar seu repositório remoto, registrar commits, branches, revisão e tag reais.
6. Preencher autores, horas, custos efetivos e divisão real da equipe.
