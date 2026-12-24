# O que é um ATS? Evidências, estudos e plataformas reais

[English version](ATS.en.md) · [Voltar ao README](../README.md)

Antes de avaliar vagas ou ajustar seu currículo, vale entender o software que costuma ficar entre a sua candidatura e a pessoa recrutadora.

## 1. Definição objetiva

**ATS** é a sigla para ***Applicant Tracking System*** (em português, **Sistema de Rastreamento de Candidatos**). É o software usado por departamentos de RH e empresas de recrutamento para publicar vagas, receber inscrições, extrair texto de currículos, aplicar perguntas eliminatórias (*knockout questions*), filtrar perfis por critérios ou palavras-chave e acompanhar cada etapa do processo seletivo.

### O que é fato e o que é mito

- **Fato:** quando uma única vaga recebe centenas ou milhares de currículos, empresas dependem de ATS para transformar PDFs e formulários em um banco de dados pesquisável, aplicar filtros (como cidade, senioridade, idiomas e ferramentas) e ordenar candidaturas por aderência.
- **Fato:** currículos com texto não selecionável (PDF escaneado ou imagem), colunas complexas, tabelas aninhadas ou termos muito fora do vocabulário da vaga podem ter leitura parcial na extração automática, reduzindo sua visibilidade nas buscas internas dos recrutadores.
- **Mito comum:** nem todo ATS funciona como um "robô autônomo" que descarta sozinho todo currículo que não atinge uma nota secreta. Na prática, muitos sistemas apenas **armazenam, filtram e ordenam** candidatos para que recrutadores humanos pesquisem a base. O problema surge quando filtros rígidos, perguntas eliminatórias mal calibradas ou ranqueamentos pouco transparentes deixam bons perfis enterrados no fim da fila.

---

## 2. O que mostram estatísticas, estudos e meta-análises confiáveis

A primeira tabela traz só trabalhos **revisados por pares**, e diz se cada número foi conferido no texto completo da versão publicada. A segunda traz pesquisas de opinião feitas por empresas e trabalhos ainda sem revisão: servem de contexto, não de prova. O site e o README usam só a primeira.

| Fonte e tipo | Ano | Principais achados verificados | Referência |
| --- | --- | --- | --- |
| **Moritz, Pomrehn, Steinmetz & Wehner** (*Human Resource Management Review*, **meta-análise**) | 2026 | Meta-análise de **53 estudos** (**73 amostras**, **24.578 participantes** e **365 tamanhos de efeito**, publicados de 2019 a 2025) que comparam decisões por algoritmo e decisões humanas no RH, em seleção, carreira e avaliação de desempenho. Decisões por algoritmo estão associadas a percepção menor de justiça (inclusive procedimental), de equidade e de confiança, e a menor atratividade da empresa e intenção de se candidatar. Os efeitos são pequenos (correlações de 0,12 a 0,21), vêm quase todos de cenários experimentais e não apareceram entre gestores de RH. Conferido no texto completo. | [DOI: 10.1016/j.hrmr.2026.101135](https://doi.org/10.1016/j.hrmr.2026.101135) |
| **Wilson & Caliskan** (University of Washington, *AAAI/ACM AIES*, auditoria empírica) | 2024 | Em mais de **3 milhões de comparações currículo-vaga** usando três modelos abertos de *embeddings* de texto, em 9 ocupações, nomes associados a pessoas brancas foram favorecidos em **85,1%** dos casos, com desvantagem interseccional acentuada para homens negros. Uma errata publicada pelas autoras no arXiv em agosto de 2026 informa que os resultados só de gênero estavam invertidos, por isso eles não aparecem aqui; os de raça e os interseccionais foram replicados. Lido por inteiro. | [DOI: 10.1609/aies.v7i1.31748](https://doi.org/10.1609/aies.v7i1.31748) |
| **Wilson, Sim, Gueorguieva & Caliskan** (University of Washington, *AAAI/ACM AIES*, 2025, experimento revisado por pares) | 2025 | **528 pessoas** escolheram currículos com e sem sugestões de uma IA simulada. Sem IA, ou com IA sem preferência racial, escolheram todos os grupos por igual. Com IA enviesada, seguiram a preferência dela em até **90%** das vezes, e mesmo quem achou a sugestão ruim ou pouco importante podia ser influenciado. Lido por inteiro. | [DOI: 10.1609/aies.v8i3.36749](https://doi.org/10.1609/aies.v8i3.36749) |
| **Wilson, Sim, Gueorguieva, Chatterjee & Caliskan** (*ACM FAccT*, reanálise do experimento de 2025) | 2026 | Reanalisa o tempo de leitura dos currículos do **mesmo experimento com 528 participantes**, não uma amostra independente. Após os filtros, analisa **6.417 observações** de currículos (pp. 5696–5697). O maior contraste relatado foi **55,6% mais tempo de leitura sem recomendações de IA do que com recomendações neutras** (razão 1,556; IC 95%: 1,425–1,70; p. 5701). A condição sem IA vinha sempre primeiro; a prática com a tarefa pode explicar parte da diferença, impedindo atribuí-la só à IA (apêndice I, pp. 5724–5725). São cenários experimentais nos Estados Unidos, não contratações reais. Versão publicada lida por inteiro. | [DOI: 10.1145/3805689.3812381](https://doi.org/10.1145/3805689.3812381) |
| **Hunkenschroer & Luetge** (*Journal of Business Ethics*, **revisão sistemática**) | 2022 | Revisão sistemática de **51 artigos**, publicados em 40 periódicos de direito, gestão, psicologia organizacional e computação (a busca incluiu também textos para profissionais), sobre a ética do uso de IA no recrutamento e na seleção. Mapeia oportunidades, riscos (viés, falta de transparência e de explicação) e formas de reduzir esses riscos. Conferido no texto completo. | [DOI: 10.1007/s10551-022-05049-6](https://doi.org/10.1007/s10551-022-05049-6) |
| **Köchling & Wehner** (*Business Research*, **revisão sistemática**) | 2020 | Reúne **36 artigos de 2014 a 2020** sobre discriminação e justiça em decisões algorítmicas no recrutamento, seleção e desenvolvimento de pessoas (p. 795; método e seleção, pp. 804–808). A maioria dos trabalhos é não empírica; a revisão não é uma meta-análise nem estima uma taxa geral de rejeição por ATS. Discute como dados históricos enviesados ou pouco representativos podem reproduzir discriminação e recomenda transparência, controle da qualidade dos dados e auditoria humana (pp. 836–840). Versão publicada lida por inteiro. | [DOI: 10.1007/s40685-020-00134-w](https://doi.org/10.1007/s40685-020-00134-w) |
| **Raghavan, Barocas, Kleinberg & Levy** (*ACM FAT\*/FAccT*, auditoria de fornecedores) | 2020 | Analisa o que **18 fornecedores** de avaliação algorítmica de candidatos divulgavam em abril de 2019. Em geral, os sites não deixavam claro se os modelos eram validados, nem como. Discute também como as técnicas para reduzir viés se relacionam com a lei antidiscriminação dos Estados Unidos. Lido por inteiro. | [arXiv:1906.09208](https://arxiv.org/abs/1906.09208) |

### Pesquisas de opinião e trabalhos sem revisão por pares

Pesquisas de empresas costumam ter conflito de interesse e método fechado. *Preprints* e *working papers* ainda não passaram por revisão. Use estes números com cuidado.

| Fonte e tipo | Ano | Principais achados verificados | Referência |
| --- | --- | --- | --- |
| **Xu, Li & Jiang** (resumos de 1 e 2 páginas revisados na *ACM EAAMO* e na *AAAI/ACM AIES*, 2025; o artigo completo, com método e tabelas, é *preprint*) | 2025 | Modelos de linguagem preferiram currículos escritos por eles mesmos. Em simulações de **24 ocupações**, quem usou o mesmo modelo do avaliador teve de **23% a 60%** mais chance de ser pré-selecionado do que pessoas igualmente qualificadas com currículo escrito por humanos. | [EAAMO](https://doi.org/10.1145/3757887.3767676), [AIES](https://doi.org/10.1609/aies.v8i3.36755), [arXiv:2509.00462](https://arxiv.org/abs/2509.00462) |
| **Harvard Business School & Accenture** (mesmo estudo da linha abaixo, dados de adoção) | 2021 | **63%** dos empregadores ouvidos nos Estados Unidos, no Reino Unido e na Alemanha usam um sistema de gestão de recrutamento (**75%** nos Estados Unidos e **69%** entre empresas com mais de 1.000 pessoas). Entre os que usam, mais de **90%** o empregam para filtrar ou ordenar candidatos. | [Harvard Business School (Item 60682)](https://www.hbs.edu/faculty/publications/60682) |
| **Harvard Business School & Accenture** (Fuller, Raman, Sage-Gavin & Hines, *Hidden Workers: Untapped Talent*) | 2021 | **88% dos empregadores** concordam que sistemas automatizados de triagem filtram candidatos qualificados em funções de alta especialização, e **94%** concordam no caso de funções de qualificação intermediária, por não coincidirem exatamente com os critérios ou palavras-chave da descrição da vaga. | [Harvard Business School (Item 60682)](https://www.hbs.edu/faculty/publications/60682) |
| **Galdin & Silbert** (dados de uma plataforma de trabalho e modelo simulado, *preprint*) | 2025 | Quando o texto da candidatura deixa de indicar a capacidade de quem escreve, os **20% mais capazes** são contratados **19% menos** e os 20% menos capazes, **14% mais**. | [arXiv:2511.08785](https://arxiv.org/abs/2511.08785) |
| **Gao, Jiang & Yan** (auditoria de 14 modelos de linguagem, *preprint*) | 2026 | Com **24.024 pares** de perfis idênticos, exceto pelo nome, por modelo, só o modelo de 2023 favoreceu nomes associados a pessoas brancas (**2,12 pontos percentuais**). Os lançados a partir de 2024 não mostraram diferença ou favoreceram nomes associados a pessoas negras (até **3,01 pontos**). Contrasta com Wilson & Caliskan: o viés depende do modelo e do método. | [arXiv:2606.28978](https://arxiv.org/abs/2606.28978) |
| **Pagan, Ebling, Ionescu & Hannák** (auditoria com cartas de apresentação, *preprint*) | 2026 | Em **414.000 avaliações**, com 11 modelos que escrevem e 9 que avaliam, a preferência pelo próprio texto foi fraca e, com a carta lida sozinha, ocorreu nos dois sentidos. O efeito maior foi a desvantagem de cartas escritas por modelos pequenos, executados localmente. Contrasta em parte com Xu, Li & Jiang. | [arXiv:2610.41866](https://arxiv.org/abs/2610.41866) |
| **Jabarian & Henkel** (agentes de voz, experimento de campo, *working paper*) | 2026 | Em cerca de **70 mil candidaturas** para atendimento ao cliente nas Filipinas, quem foi entrevistado por um agente de IA teve **12%** mais chance de receber proposta. Recrutadores humanos avaliaram as entrevistas e decidiram. | [arXiv:2607.28222](https://arxiv.org/abs/2607.28222) |
| **Aka, Palikot, Ansari & Yazdani** (entrevista com IA, dois experimentos, *preprint*) | 2026 | Em vagas júnior de tecnologia, quem foi selecionado com ajuda da entrevista por IA passou mais na entrevista humana final (**17,5 a 20 pontos percentuais**, com margem de erro grande). **75%** dos convidados não concluíram a entrevista com IA. Dois autores são ligados à plataforma micro1. | [arXiv:2507.08029](https://arxiv.org/abs/2507.08029) |
| **Greenhouse** (pesquisa de opinião de uma empresa que vende entrevistas com IA) | 2026 | Entre **1.200 pessoas** que procuram emprego nos Estados Unidos, **63%** já foram entrevistadas por uma IA, **70%** não foram avisadas com clareza antes e **38%** desistiram de um processo por causa disso. | [Greenhouse](https://www.greenhouse.com/newsroom/63-of-job-seekers-have-faced-an-ai-interview-most-havent-had-a-good-one-yet) |
| **Robert Half** (pesquisa de opinião de uma empresa de recrutamento, Brasil) | 2026 | **74%** dos responsáveis por contratação dizem que candidaturas feitas com IA aumentaram o tempo para preencher uma vaga. | [Robert Half](https://www.roberthalf.com/br/pt/sobre-robert-half/imprensa/candidaturasgeradas) |
| **Michael Page**, *Talent Trends* (pesquisa de opinião de uma empresa de recrutamento) | 2026 | **73%** dos candidatos brasileiros usam IA para adaptar o currículo e **55%** dos gestores a usam em etapas do recrutamento. Dados lidos na imprensa, não no relatório original. | [InfoMoney](https://www.infomoney.com.br/carreira/todo-mundo-usa-ia-no-curriculo-e-o-rh-ja-nao-sabe-quem-e-quem/) |

---

## 3. Plataformas que operam como ATS hoje em dia

Muitas vezes você já passou por um ATS sem perceber: basta clicar em "Candidatar-se" e notar o endereço da página mudar para o portal de recrutamento de um desses fornecedores.

### Amplamente usadas no Brasil

| Plataforma | Perfil típico de uso | Cobertura no VagaXcore |
| --- | --- | --- |
| **[Gupy](https://www.gupy.io)** | Muito presente em médias e grandes empresas no Brasil (incorporou também a antiga Kenoby). Usa formulários estruturados, etapas de testes e ordenação por aderência para o recrutador. | Coleta pública direta (API do portal, sem login). |
| **[Sólides](https://solides.com.br/)** | Popular em pequenas e médias empresas no Brasil; combina gestão de vagas com mapeamento comportamental. | Coleta pública direta via MCP oficial de candidatos (sem login). |
| **[Quickin](https://www.quickin.io/)** | Usada por consultorias de recrutamento, times enxutos e empresas de tecnologia para triagem e *hunting*. | Coleta pública incremental via sitemap e JSON-LD (sem login). |

### Muito presentes em empresas de tecnologia e vagas globais/remotas

| Plataforma | Onde costuma aparecer |
| --- | --- |
| **[Workday](https://www.workday.com)** | Grandes multinacionais e corporações da Fortune 500. |
| **[Greenhouse](https://www.greenhouse.com)** | Empresas de tecnologia em crescimento, startups e companhias globais. |
| **[Lever](https://www.lever.co)** | Times de tecnologia, produto e startups internacionais. |
| **[Ashby](https://www.ashbyhq.com)** | Startups de tecnologia e empresas *remote-first*. |
| **[SmartRecruiters](https://www.smartrecruiters.com)** | Empresas médias e grandes com operações em vários países. |
| **[iCIMS](https://www.icims.com)** | Grandes operações corporativas de alto volume (varejo, indústria, serviços). |
| **[Oracle Recruiting](https://www.oracle.com/human-capital-management/recruiting/)** (inclui legado Taleo) | Grandes corporações e grupos tradicionais. |
| **SAP SuccessFactors** | Multinacionais que operam sobre o ecossistema SAP. |

*(Nota: portais como LinkedIn, Indeed, Glassdoor, Catho, ProgramaThor, Trampos.co e MeuHome atuam primariamente como agregadores ou quadros de vagas que, com frequência, redirecionam a candidatura para um dos ATS acima.)*

---

## 4. Como o VagaXcore se posiciona nesse cenário

O **VagaXcore** **não** é um simulador oficial de algoritmos proprietários de ATS e **não** atribui uma nota punitiva ao candidato.

O **Fit local (0 a 100)** faz o caminho inverso: uma **triagem transparente da vaga para você**, rodando 100% na sua máquina, para mostrar de forma aberta:

1. Quais requisitos técnicos do anúncio têm evidência real no seu currículo e quais são lacunas genuínas.
2. Se a senioridade, a área e a modalidade (remoto, híbrido ou presencial) combinam com o que você procura.
3. Quais competências aparecem com mais frequência nas vagas da sua área, para orientar seu estudo de forma honesta, sem *keyword stuffing* e sem bots de candidatura em massa.

---

## 5. Checklist prático de formatação (Canva, Word e Gupy)

Se você mantém uma versão visual do currículo (especialmente em **Design**, feita no **Canva**, Figma ou Illustrator), vale manter também uma versão simples em texto selecionável para envio nos portais ATS:

- **Prefira coluna única e texto selecionável:** use `.pdf` gerado com texto real ou `.docx` simples. Evite salvar o currículo como imagem ou PDF achatado.
- **Evite tabelas, caixas de texto e barras de habilidade:** parsers automáticos costumam quebrar a ordem de leitura em layouts com duas colunas, ícones soltos ou gráficos de nível (ex.: 4 de 5 estrelas em Figma).
- **Mantenha contato e links no corpo do documento:** coloque e-mail, LinkedIn e link de portfólio (Behance, Dribbble, site) ou GitHub no corpo da página, fora de cabeçalhos e rodapés ocultos.
- **Espelhe a sigla e o nome por extenso (quando for real na sua experiência):** exemplo: `IAM (Identity and Access Management)` ou `UX/UI (User Experience / User Interface)`.
- **Preencha os campos estruturados da Gupy e de outros portais:** anexar o PDF não substitui o preenchimento de experiências, formação e habilidades no formulário da plataforma.
- **Use o checklist local do VagaXcore:** ao importar seu `.pdf`, `.docx`, `.txt` ou `.md` na tela **`/configurar`**, o sistema exibe uma verificação determinística local (texto selecionável, seções, links, sinais de tabelas/caixas de texto e evidências concretas) sem enviar seu arquivo para nenhum servidor.
