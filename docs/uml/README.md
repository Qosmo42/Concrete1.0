# Diagramas UML — ParkFlow 2.6

Os quatro diagramas representam o escopo atual: registrar a vaga do carro, calcular rota de pedestres, avançar etapas e gerenciar estados de vagas. Não existem busca de vagas disponíveis, categorias, reserva ou gestão administrativa de trechos.

Arquivos-fonte editáveis e exportações PNG:

- Casos de uso: `casos-de-uso.puml`, `casos-de-uso.dot`, `casos-de-uso.png`.
- Classes: `classes.puml`, `classes.dot`, `classes.png`.
- Sequência: `sequencia-encontrar-carro.puml` (fonte PlantUML), `sequencia-encontrar-carro.svg` e `sequencia-encontrar-carro.png` (diagrama de sequência renderizado).
- Atividades: `atividades-encontrar-carro.puml`, `atividades-encontrar-carro.dot`, `atividades-encontrar-carro.png`.

Os `.puml` são fontes PlantUML editáveis e representam os diagramas UML. Os `.dot` são fontes Graphviz dos diagramas de casos de uso, classes e atividades. O diagrama de sequência é exportado pelo script `scripts/render_sequence_svg.py` para SVG/PNG, mantendo lifelines e mensagens ordenadas. Para regenerar as imagens de Graphviz, execute na pasta `docs/uml`:

```bash
dot -Tpng casos-de-uso.dot -o casos-de-uso.png
dot -Tpng classes.dot -o classes.png
dot -Tpng atividades-encontrar-carro.dot -o atividades-encontrar-carro.png
```

Os diagramas devem ser revistos sempre que classes, casos de uso ou fluxo de navegação mudarem.

Para regenerar a sequência SVG/PNG, execute na raiz do projeto: `py -3 scripts/render_sequence_svg.py`. A fonte UML editável completa está em `sequencia-encontrar-carro.puml`.
