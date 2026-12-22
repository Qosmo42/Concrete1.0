# Grafo de risco de empresas brasileiras

![tests](https://github.com/tavarestn/company-risk-graph/actions/workflows/ci.yml/badge.svg)
![dados](https://img.shields.io/badge/dados-CGU%20·%20Receita%20·%20Banco%20Central-009c3b)

**Quais empresas estão a um sócio de distância de uma empresa sancionada? O grafo cruza o quadro de sócios
da Receita Federal (28,8 milhões de linhas) com as sanções da CGU e os processos sancionadores do Banco
Central, todos dados públicos, sem expor nenhuma pessoa física.**

> *English summary: a company risk graph for Brazil. It joins the Receita Federal partners registry with CGU
> sanction lists (CEIS, CNEP, leniency agreements) and Central Bank enforcement data to find companies that
> share a partner or an ownership link with a sanctioned company. People are kept only as salted hashes.*

## O que os dados mostram (dezembro de 2026)

![Funil](docs/figures/01_funil.png)

- **13.049 empresas** têm sanção registrada: 9.629 no CEIS, 1.040 no CNEP, 120 com acordo de leniência
  e 2.578 punidas em processo sancionador do Banco Central. 11.855 aparecem no cadastro de sócios.
- Elas têm **24.797 sócios** (22.597 pessoas e 2.179 empresas).
- **69.059 empresas sem sanção** compartilham ao menos um sócio ou uma relação de participação com uma
  sancionada. São 0,4% das 17,3 milhões de empresas com sócios no cadastro.
- **11.726** delas tocam 2 ou mais sancionadas, e **1.059** tocam 5 ou mais.
- **1.537 empresas sancionadas** estão ligadas a outra sancionada pelos sócios.
- **266 pessoas** são sócias de 3 ou mais empresas sancionadas.

![Distribuição](docs/figures/02_distribuicao.png)

![Exemplo](docs/figures/03_exemplo_anonimizado.png)

## Para que serve

Em KYB (conhecer o cliente pessoa jurídica) e em due diligence de fornecedores, a pergunta não é só "esta
empresa tem sanção?", mas "**quem está por trás dela já esteve por trás de uma sancionada?**". O grafo
responde isso para o país inteiro e ordena as empresas pelo número de sancionadas que alcançam, para a
diligência reforçada começar pelo fim da cauda.

## Como funciona

| Etapa | O que faz |
|---|---|
| [`sources.py`](src/crg/sources.py) | Lê CEIS, CNEP e acordos de leniência (CGU) e os processos sancionadores do Banco Central. Só empresas entram como sementes |
| [`graph.py`](src/crg/graph.py) | Lê os 10 arquivos de sócios da Receita com DuckDB, monta as ligações e faz um salto: sancionada → sócio → outras empresas do sócio, mais as relações de participação nos dois sentidos |
| [`charts.py`](src/crg/charts.py) | Gera os gráficos só com números agregados e identificadores anonimizados |

O grafo inteiro roda em cerca de 15 segundos num notebook comum.

## Privacidade e uso responsável

- **Pessoas físicas nunca aparecem.** Cada sócio pessoa vira um código (hash SHA-256 com sal) feito do nome
  com os 6 dígitos visíveis do CPF mascarado. Nomes e CPFs não saem do módulo e não estão no repositório; um
  teste automático verifica isso.
- **O repositório publica só agregados.** A lista de empresas ligadas não é publicada: ter um sócio em
  comum com uma sancionada **não é irregularidade**. Pode ser um grupo familiar, um gestor profissional
  ou um homônimo.
- Quem rodar localmente consegue consultar ligações de um CNPJ específico, para uso em diligência, e
  continua responsável pelo uso que faz disso (LGPD).

## Rodar

1. Baixe para uma pasta `data/raw/`:
   - CEIS, CNEP e acordos de leniência no [Portal da Transparência](https://portaldatransparencia.gov.br/download-de-dados);
   - os processos sancionadores do Banco Central em
     `https://olinda.bcb.gov.br/olinda/servico/Gepad_QuadroPenalidades/versao/v1/odata/QuadroGeralProcessoAdministrativoSancionador?$format=json`, salvos como `pas.json`;
   - os arquivos `Socios0.zip` a `Socios9.zip` dos [dados abertos do CNPJ](https://arquivos.receitafederal.gov.br), descompactados em `data/raw/csv/`.
2. Rode:

```bash
pip install -r requirements.txt
python scripts/build.py --raw data/raw
pytest -q
```

## Limites

- O cadastro da Receita traz só os sócios **atuais**, sem histórico.
- Pessoas com mesmo nome e mesmos dígitos visíveis do CPF são tratadas como a mesma pessoa (raro, mas possível).
- Sanções do CEIS com data final já passada foram mantidas na contagem de sementes; a coluna `active` permite filtrar.
- Fotografia de dezembro de 2026: sanções da CGU de 18/12/2026 e quadro de sócios de 12/2026.

## Fontes e licenças

CGU, Portal da Transparência (dados abertos, Lei de Acesso à Informação); Banco Central do Brasil, quadro
de penalidades (ODbL); Receita Federal, dados abertos do CNPJ. Nenhum dado bruto é redistribuído aqui.

---
Feito por **Antonio Tavares**: KYC, crimes financeiros, dados e automação com IA.
