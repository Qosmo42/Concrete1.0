# Changelog

Todas as mudanças relevantes do **VagaXcore** estão registradas neste arquivo.

O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/), e o projeto adota o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [Não publicado]

## [0.8.0] - 2026-12-22

### Adicionado

- Ao mudar algo em Configurar, uma barra no rodapé mostra "Salvar preferências" sem precisar rolar até o fim da página.
- A tela Vagas, quando está vazia, tem o botão "Buscar vagas agora", e não só o comando do terminal.
- Quando a busca feita em Configurar termina, aparece o botão "Ver vagas". Se nenhuma vaga sobrar, a mensagem diz se foram os filtros ou as fontes.

### Corrigido

- Salvar as preferências antes da primeira coleta não mostra mais uma data de atualização, como se a busca já tivesse terminado.
- Em Configurar, o aviso "Seleção sugerida a partir das suas preferências anteriores" some quando você escolhe outra área ou salva.

## [0.7.0] - 2026-12-22

### Adicionado

- A parte de requisitos do Fit agora separa o que é obrigatório do que é diferencial. O que o anúncio marca como "diferencial", "desejável" ou "nice to have" conta metade, e o Raio-X mostra à parte. O Mercado ordena o que estudar primeiro pelos requisitos e mostra em quantas vagas o termo é só um diferencial. O que não está claramente marcado conta como antes.

### Modificado

- Os READMEs explicam que o Fit segue regras fixas, sem IA, como a atualização confere o arquivo baixado e os avisos do Windows e do macOS na primeira abertura.
- Nomes de especialidades mais claros: "Motion, vídeo e 3D", "Blue Team / SOC", "Red Team / Pentest" e "Linux, servidores e banco de dados". A especialidade já salva continua funcionando.
- Os iniciadores abrem o navegador quando o servidor está pronto, na porta que ele realmente usa, e não mais depois de 2 segundos fixos.
- A coleta de Design ficou mais rápida: menos buscas repetidas e mais termos em cada busca no LinkedIn. Um `config.yml` salvo por uma versão anterior mantém `group_size: 3`; para ter a coleta mais curta, troque para `5` em `sources.linkedin_public`.

### Corrigido

- O tempo de existência da empresa ("há 20 anos no mercado") não prejudica mais uma vaga júnior, "PL/SQL" não é mais lido como "pleno", e um nível explícito no título vale mais que "consultor".
- As habilidades são comparadas por palavras inteiras: "scala" não é mais encontrada em "escalabilidade". "React e React Native" conta as duas.
- "Desenvolvedor III" conta como sênior, e "Analista de Gerência de Redes" não é mais tratado como cargo de gestão.
- Uma vaga que ficou sem detalhes por falha de rede é tentada de novo depois de 6 horas, e não de 7 dias, e uma coleta interrompida guarda os detalhes já lidos.
- Recalcular as notas mantém o estado das fontes da última coleta.
- O texto entre "<" e ">" que não é uma tag, como em "< 2 anos ou > 1 projeto", volta a aparecer.
- A área de Segurança encontra "Cyber Segurança", "Segurança Ofensiva", "Redes e Segurança" e cargos de vulnerabilidades, e não confunde mais segurança do trabalho, alimentar, patrimonial ou viária com segurança da informação.
- A área de Design encontra plurais como "Editor de Vídeos" e não confunde mais design mecânico, eletrônico ou de interiores com UX/UI. "Design Engineer" só conta quando o anúncio também cita um termo de design digital.
- Em QA, títulos que dizem só "QA" ou "Analista de Testes" contam para "Testes manuais e funcionais", antes chamada "Geral", e também para "Automação" quando a descrição pede automação de testes. "Analista de Testes Automatizados" conta só para "Automação".
- Vagas de administração de banco de dados (DBA) são encontradas em Infra e cloud, e as de TOTVS, Protheus e ADVPL em "SAP e ERP".
- O exemplo do site também mostra "Pesquisa UX", e um teste compara o site com os pacotes.
- Salvar a tela Configurar mantém o que foi escrito à mão no `config.yml`, como `check_updates: false`, `max_days` e os limites das fontes.
- Uma coleta e uma atualização não começam mais ao mesmo tempo, e as notas não são recalculadas no meio de uma coleta.
- Na instalação como pacote Python, a atualização volta para a versão anterior quando a nova falha. A mesma versão ou uma mais antiga nunca é instalada.
- Quando uma atualização falha e as dependências também não podem ser restauradas, a mensagem diz que os arquivos voltaram e o que fazer.
- O `iniciar-windows.bat` mostra erro para qualquer código de falha, funciona em pastas de rede e avisa quando falta o arquivo da atualização.
- Mais de 300 habilidades são recusadas com uma mensagem, em vez de cortadas em 100 sem aviso.
- Pedidos com JSON inesperado recebem uma resposta clara, e não um erro do servidor.
- A espera depois de um bloqueio do LinkedIn não passa mais do limite de tempo da fonte.

### Segurança

- Instruções dirigidas a ferramentas de IA também são encontradas quando estão divididas por tags, escritas como entidades HTML ou sem acentos. Mais formas de esconder texto são reconhecidas, e a empresa e o local da vaga também são limpos.
- Os anúncios são limpos antes de juntar os duplicados, para que um texto escondido não faça uma cópia ser a escolhida.
- Ler a modalidade e o HTML escondido de um anúncio não fica mais muito lento em textos cheios de links ou tags incompletos.
- O servidor local recusa alterações pedidas por outros sites da mesma máquina e bloqueia objetos incorporados e a troca do endereço base da página.

## [0.6.2] - 2026-12-21

### Adicionado

- O `packs/tech-br.yml` ganhou as tecnologias brasileiras da Pesquisa Código Fonte 2026 e assistentes de programação com IA: `ADVPL`/`TOTVS Protheus`, `Salesforce`/`Apex`/`Lightning`/`LWC`, `Clojure`, `CodeIgniter`, `VB.NET`, `Automation Anywhere`, `Blue Prism`, `Claude Code`, `GitHub Copilot`, `Cursor`, `Codex CLI`, `Microsoft Copilot`, `Gemini Code Assist`, `Amazon Q Developer` e `Devin`, com proteções em `skill_families` e `ambiguous_terms` (`apex`, `lwc`, `cursor`, `copilot`).
- Registro opcional de `origin` e `referred_by` ("Origem / Indicação") no `ApplicationStore`, em `POST /api/jobs/manual`, na janela de vaga externa em `Vagas` e nos cartões e no resumo do Kanban em `Candidaturas`.

### Modificado

- O exemplo do site também mostra a porcentagem de requisitos atendidos, ao lado da contagem.
- A configuração inicial agora separa a área de busca da especialidade que mais interessa à pessoa, que expressa interesse, e não domínio. A coleta cobre toda a área escolhida; as outras especialidades da área continuam nos resultados, com 10 em vez de 20 pontos de área. A configuração pela tela e pelo terminal aceita essas preferências, e as configurações antigas com várias trilhas continuam funcionando como antes. Escolher uma área nunca atribui habilidades à pessoa. O título decide a área; a descrição só conta com dois termos distintos da área e nunca vale mais que um título de outra área.
- A revisão publicada de Köchling e Wehner (2020) e a reanálise de Wilson et al. (FAccT 2026) entraram no site, nos dois READMEs e nos dois guias de ATS, depois da leitura do texto completo, com as páginas citadas e as limitações. O artigo de 2026 reaproveita a amostra de 2025; sua comparação do tempo de visualização se confunde com a ordem das tarefas.

### Corrigido

- "Diretor(a) de Arte" não é mais descartado como cargo de gestão.
- Os links do menu do site param logo abaixo do menu; o desconto pelo menu fixo era aplicado duas vezes.
- Os botões de especialidade do site mantêm a altura quando a área tem uma única linha deles, como em QA.

## [0.6.1] - 2026-12-21

### Modificado

- O site, o `README` e o `docs/ATS` citam só estudos revisados por pares e lidos por inteiro. Pesquisas de empresas, preprints e textos para discussão foram para uma tabela separada no `docs/ATS`, identificados como tais.
- O site não deixa mais o elemento em foco atrás do menu fixo, respeita o tamanho de fonte padrão de quem lê e liga os termos do exemplo a uma contagem publicada (`docs/TERMOS_DO_SITE.md`).

### Corrigido

- A tela **Configurar** volta a abrir no Windows em português com Python 3.15. A resposta do Agendador de Tarefas do Windows traz acentos em uma codificação antiga, o que fazia a página falhar com erro 500.

## [0.6.0] - 2026-12-21

### Adicionado

- Botão **Excluir** para vagas externas em `Vagas` (`DELETE /api/jobs/manual/<id>`). Ele pede confirmação e deixa a pessoa escolher se a vaga também sai de `Candidaturas`.

### Modificado

- O site mostra cada tela em abas que mudam sozinhas, com pausa, setas, teclado e gesto de deslizar, nos temas claro e escuro, e tem seções sobre IA na contratação e sobre agentes de IA que entrevistam, com suas fontes e limites. Uma página nova, `/fit/`, explica cada regra da nota Fit com um exemplo e seus limites. O título passa uma vez pelos verbos e para, então o botão de pausa saiu.
- O exemplo do Raio-X no site é interativo: quem visita escolhe uma área e uma especialidade, marca o que sabe e vê quantos requisitos atende e como a nota é somada, com a mesma conta do programa. O menu fica na tela, e cada seção abre com o que importa à vista. Os celulares recebem capturas próprias, mais leves, e permitem deslizar entre as telas.
- Novas capturas de tela, em português e com as telas atuais.

### Corrigido

- O `README` e o `docs/ATS` tinham números errados da meta-análise de 2026 (ela cobre 53 estudos e 24.578 participantes) e resultados de gênero que os autores da auditoria de viés de 2024 depois informaram estar invertidos. Um número de adoção que não pôde ser conferido foi trocado pela pesquisa de Harvard.
- Salvar de novo uma vaga externa com a descrição corrigida atualiza a lista mesmo depois de uma coleta.

## [0.5.0] - 2026-12-21

### Adicionado

- Leitura local de currículos `.docx` (Word), só com a biblioteca padrão (`zipfile` e leitor de XML com limite de tamanho e recusa de `<!DOCTYPE`/`<!ENTITY`), e uma lista de verificação local de legibilidade, com regras fixas (`audit_cv_readability()` / `inspect_cv_file()`), mostrada em `/configurar` depois do envio.
- Análise e registro de vagas externas (`+ Analisar vaga avulsa`): `POST /api/jobs/analyze`, `POST /api/jobs/manual`, `pipeline.evaluate_single_job()` e o arquivo `data/manual_jobs.json`, cujas vagas os filtros não descartam ao rodar `--rerender`, com uma janela em `Vagas` e um atalho em `Hoje`.
- Lista prática de formatação para ATS (Canva, Word, PDFs com várias colunas e campos de formulário da Gupy) em `docs/ATS.md` e `docs/ATS.en.md`.

### Modificado

- O README mostra o logotipo, e seu mapa mental dá a cada ramo uma cor própria, legível nos temas claro e escuro.
- O site agora explica como a nota funciona e é o ponto de partida para instalar. O título alterna entre o que o programa faz, com um botão de pausa. O README se concentra no terminal, no desenvolvimento e nos detalhes técnicos.

## [0.4.0] - 2026-12-21

### Adicionado

- Iniciador de duplo clique para macOS (`iniciar-mac.command`) e coletas agendadas no macOS (launchd), em `vxcore schedule` e em `/configurar`.
- O `iniciar-windows.bat` conclui a atualização e abre o VagaXcore de novo na mesma janela.
- Os releases agora incluem o `vagaxcore.zip`, o pacote Python e o `SHA256SUMS.txt`, gerados quando uma tag de versão é enviada.
- Página de download e instalação com o passo a passo de cada sistema: https://vagaxcore.thales-salata.dev/
- **Atualização pelo próprio programa:** um botão "Atualizar agora" em `Hoje` e em `/configurar`, e o comando `vxcore update` (`--check` só verifica, `--yes` pula a pergunta). Funciona em instalações por `.zip`, Git e pacote Python: os downloads vêm só do GitHub Releases e precisam ter o SHA-256 publicado, os arquivos de `data/` são copiados antes para `data/backups`, e a versão anterior volta se a nova não iniciar. No Docker, mostra o comando certo para rodar no computador.
- Seção **6. Atualizações** em `/configurar`, com a versão instalada e "Verificar agora", e um pequeno selo nas outras páginas.
- Notificação do sistema sobre uma versão nova depois de uma coleta agendada, uma vez por versão, no Linux, no Windows e no macOS.
- O `scripts/build_release.py` gera os arquivos anexados a um release.
- O `packs/tech-br.yml` passou de 500 habilidades (550+ com certificações), cobrindo serviços da AWS, Microsoft Azure, GCP e Oracle/OCI, IA/agentes de IA/MCP/RAG/bancos vetoriais, Microsoft Office/Excel/Power Platform, frameworks e documentação de backend/frontend/mobile/dados, a diferenciação de `ambiguous_terms`, os `scope_alerts` de Tecnologia e Cibersegurança (`it_general_support`, `tech_sales_marketing`, `tech_admin_drift`) e os `info_signals` neutros (`oncall_shift`, `technical_test`, `travel_cnh`).
- Alertas de acúmulo de funções definidos pelo pacote (`scope_alerts`), selos informativos neutros (`info_signals`, incluindo `Pede portfólio`) e lacunas avaliadas conforme a trilha em `pipeline.py`, `Hoje` e `Vagas` (com detalhes no Raio-X), para que requisitos fora do escopo (redação, roteiros, edição de vídeo, Google Analytics, métricas de redes sociais, portfólio) sejam pontos de atenção sem baixar o Fit da pessoa.
- Pacote da área de Design (`packs/design-br.yml`) e perfil fictício (`examples/design-ux-ui/`), cobrindo UX/UI e Design de Produto, Design Gráfico e Visual, Marca, Motion/3D, Redes Sociais e Pesquisa UX, com exclusões de falsos positivos brasileiros e configuração inicial independente do pacote em `wizard.py` e `/configurar`.
- Rotas de coleta local com um clique, só no computador (`POST /api/run`, `GET /api/run/status`), e botões **"Buscar vagas agora"** em `Hoje` e `/configurar`.
- Iniciadores para quem baixa o `.zip` (`iniciar-windows.bat` e `iniciar-mac-linux.sh`), fáceis para iniciantes, e guias de instalação pelo `.zip` em `README.md` e `README.en.md`.
- Verificação discreta de novas versões (`core/update_check.py`), com cache local de 24 horas (`data/cache/update_check.json`), opção de desligar (`check_updates: false` ou `VAGAXCORE_NO_UPDATE_CHECK=1`), faixas em `Hoje` e `/configurar` (`GET /api/update-check`), avisos no terminal em `doctor`/`run`/`serve` e guias de atualização em `README.md` / `README.en.md`.
- Agendamento com frequência flexível em mais de um sistema (`daily`, `weekdays`, `every_12h`, `every_6h`, `weekly` com `--weekday mon..sun`), pelo `systemd --user` no Linux e pelo Agendador de Tarefas no Windows, tanto no terminal (`vxcore schedule install`) quanto na seção **5. Agendamento automático** de `/configurar`, só no computador (`/api/schedule`, com orientação do comando para quem usa Docker).
- Ícones oficiais em SVG para as abas (`docs/icons/*.svg`), um mapa mental do sistema em Mermaid e a árvore de arquivos e arquitetura do projeto em `README.md` e `README.en.md`.
- Os pacotes aceitam `skill_families` (de uma habilidade ampla para ferramentas específicas) e `related_terms` (mesma área, usados só para relevância), documentados em `docs/SCHEMAS.md`.
- O pacote `tech-br` reconhece mais de 340 habilidades, com novas ferramentas, práticas e frameworks de segurança (NIST, CIS Controls, EDR, WAF, Entra ID, Zscaler, Fortinet, análise de logs, playbooks, engenharia de detecção, privilégio mínimo, criptografia), infraestrutura (Ansible, PowerShell, HashiCorp Vault, OpenVPN), backend e dados (NestJS, Flask, Kafka, RabbitMQ, Databricks) e IA aplicada (LLM, RAG, MCP, LangChain, agentes de IA).
- Os pacotes aceitam `ambiguous_terms` para nomes que também são palavras comuns, como `Make` e `Go`, e `ignored_phrases` para expressões como `go-live`.
- Os pacotes aceitam `certifications` (CISSP, CompTIA Security+, SC-200, OSCP e outras). Uma certificação no perfil conta como evidência, e a falta de uma nunca é uma lacuna.

### Modificado

- O comando curto agora é `vxcore`. O `vcore` continua funcionando.
- README (PT e EN): um mapa mental curto no topo, um guia numerado de primeiros passos para quem não programa, e seções longas e perguntas frequentes recolhíveis.
- Um aviso de atualização por momento: a faixa aparece só em `Hoje`, o `vxcore run` repete o aviso no máximo uma vez por dia e o `vxcore serve` deixa o aviso para a página.
- O Fit agora trata uma ferramenta pedida pela vaga como lacuna, a menos que o perfil cite essa ferramenta, então as notas podem ser menores que na 0.3.2 para o mesmo perfil. Importe o currículo de novo ou revise as habilidades em **Configurar** para atualizar perfis criados antes.

### Corrigido

- O servidor espera o código ficar válido antes de recarregar, então salvar ou juntar arquivos não o derruba mais.
- O pacote `design-br` registra a ferramenta escrita no currículo (`Hotjar`, `HTML`, `CSS`, `Wireframe`, `Blender`), e não o primeiro nome de um grupo relacionado, e `AI` não significa mais Illustrator.
- Uma coleta iniciada pelo navegador mostra no terminal o motivo da falha.
- A importação do currículo registra as habilidades como foram escritas (`Pytest` continua `pytest`, `PostgreSQL` continua `postgresql`), e não o primeiro nome de um grupo relacionado.
- As lacunas só listam termos que aparecem no anúncio, inclusive quando ele usa outro nome para a habilidade (`Mongo` para `mongodb`).
- Nomes que se sobrepõem são diferenciados: `React Native` não conta mais como `react`, `Anthropic API` como `rest api`, `Azure AD` como `azure` nem `SOC 2` como `soc`.
- Grafias comuns são reconhecidas como a mesma habilidade, como `ISO/IEC 27001`, `PCI DSS`, `OAuth 2.0` e `IPS/IDS`.
- `hoje.html`, `vagas.html` e `mercado.html` em `data/output/` abrem direto do disco, com estilos, scripts e links entre as páginas funcionando.

## [0.3.2] - 2026-12-21

### Segurança

- O `web/server.py` passou a validar com rigor, por padrão, o cabeçalho `Host` (`localhost`, `127.0.0.1`, `::1`), para impedir DNS rebinding contra instalações locais. Cabeçalhos `Host` com IP da rede privada só são aceitos quando o servidor é aberto à rede local de forma explícita (`allow_lan_ips` / `allow_lan`), e endereços remotos próprios (como o Tailscale Serve) exigem `server.allowed_hosts`.

### Modificado

- O texto da aba **Configurar** virou um ícone de engrenagem acessível, o botão de tema passou a alternar ícones SVG de sol e lua, e a barra superior no computador ficou em uma só linha nas 5 capturas da documentação (PR #23).
- `README.md` e `README.en.md` foram reformulados para SEO, GEO e AEO, mantendo o banner centralizado em arte ASCII (PR #22).
- As versões com suporte no `SECURITY.md` passaram a ser `0.3.x`.

### Corrigido

- As vagas sem duplicatas, antes dos filtros e dos ajustes manuais, são salvas em `output/raw_jobs.json`, para que o `--rerender` e as mudanças de filtro em `/configurar` (como voltar de `Remoto` para `Tanto faz`) recuperem vagas filtradas antes sem uma nova coleta.
- As correções manuais de modalidade em `data/job_modalities.json` são aplicadas dentro de `pipeline.run_pipeline()`, antes dos filtros e depois da busca de detalhes, para que valham no `--rerender`.
- `tracks`, `preferred_modalities` e `preferred_contracts` são validados contra as definições do pacote, e `assemble_config()` e `validate_config()` rodam antes de gravar `config.yml` e `candidate_profile.yml` em `/api/setup` e `wizard.run_init()`.
- A pasta `packs/` é incluída em `vagaxcore/packs` pelo `force-include` do Hatchling no `pyproject.toml`, para que o pacote Python gerado contenha `packs/tech-br.yml`.

## [0.3.1] - 2026-12-21

### Modificado

- As expressões repetidas `Vaga Score + Vagas Core` e `Raio-X` saíram do README e do subtítulo do banner ASCII do terminal (PR #20).
- Todas as capturas da interface (`docs/screenshots/*.png`) foram refeitas para mostrar as 5 abas de navegação, e entrou `docs/screenshots/configurar.png`, com a tela `/configurar`.

### Corrigido

- Títulos com `fullstack` / `full-stack` / `full stack` explícito têm prioridade em `pipeline._classify_track()`, para que vagas fullstack que citam várias ferramentas de backend e frontend sejam classificadas como `fullstack`, e não `backend`.

## [0.3.0] - 2026-12-21

### Adicionado

- Tela local de configuração e preferências (`/configurar`, `POST /api/setup`, `POST /api/setup/parse-cv`), com redirecionamento automático de `/` na primeira abertura, quando falta o `data/config.yml`, leitura local de currículo em `.pdf`/`.txt`/`.md` e edição pelo navegador de perfil, cidades, trilhas, habilidades, exclusões e fontes (PR #14).
- Preferências flexíveis de vaga em `/configurar`, na configuração pelo terminal (`vcore init`), em `pipeline.filter_jobs()` e em `scoring/fit_engine.py`: vários níveis ao mesmo tempo (`Estágio`, `Trainee`, `Júnior`, `Pleno`, `Sênior`, com um modo próprio de Fit para `senior`), modalidade (`Remoto`, `Híbrido`, `Presencial` ou `Tanto faz`) e tipo de contrato (`Estágio`, `Trainee`, `CLT`, `PJ` ou `Tanto faz`) (PR #17).
- Níveis de busca próprios para Segurança da Informação / Cibersegurança (`security` e `security_internship` em `packs/tech-br.yml`), mais sinônimos em PT/EN e exclusões de cargos de segurança física e do trabalho fora de TI, direcionamento automático das buscas de segurança em `wizard.py` e `query_catalog.py`, e um perfil fictício completo de cibersegurança (`examples/tech-seguranca/`) (PR #16).
- Definição de ATS (*Applicant Tracking System*) em linguagem simples, estudos conferidos, meta-análises e guias das plataformas de ATS usadas no Brasil e no mundo em `docs/ATS.md`, `docs/ATS.en.md`, `README.md` e `README.en.md` (PR #15).
- Guia passo a passo para acessar pelo celular (`Acessar pelo celular (Wi-Fi local ou Tailscale)` / `Access from your phone (local Wi-Fi or Tailscale)`) em `README.md` e `README.en.md` (PR #18).
- Formatos públicos com versão (`schema_version: 1` para `config.yml`, `jobs.json` e `search_status.json` em `core/schemas.py`, documentados em `docs/SCHEMAS.md`) (PR #13).
- Descoberta de plugins pelo `importlib.metadata.entry_points` do Python (`vagaxcore.sources`, `vagaxcore.packs`, `vagaxcore.pipeline_hooks`, `vagaxcore.web_extensions` em `core/plugins.py`) (PR #13).
- Pontos de extensão da coleta (`post_dedup`, `post_filter`, `post_score`, por `register_pipeline_hook()` ou `run_pipeline(..., hooks=...)`) e da interface (`create_app(..., extra_blueprints=..., extra_tabs=...)`) sem precisar de um fork dos módulos principais, e dicas de personalização e fork no README (PR #13).
- Agrupamento de vagas em várias cidades (`pipeline.group_multicity`), que junta anúncios repetidos com a mesma empresa, título e modalidade em cidades diferentes no cartão de maior Fit, preserva as candidaturas acompanhadas e mostra selos `+N cidade(s)` em `Hoje` e `Vagas` (PR #12).
- Seletor de ordenação na página (`Ordenar por`: `Maior Fit`, `Prioridade de ação`, `Mais recentes`, `Prazo mais próximo`), com `job_priority.js`, na tela `Vagas` (PR #12).
- Busca automática de detalhes com `fetch_detail()` e cache (`pipeline.enrich_details`) para Gupy, Sólides e Catho, usando só endereços de domínios permitidos e o arquivo `data/cache/job_details_cache.json` (PR #11).
- Limpeza de texto escondido e de injeção de instruções (`core/posting_guard.py`), que remove HTML escondido pela leitura do DOM, caracteres Unicode invisíveis ou de ofuscação e instruções explícitas para LLMs antes de calcular a nota e mostrar a vaga (PR #11).

### Corrigido

- `query_catalog.ecosystem_gaps()` passou a considerar sinônimos, para que habilidades padronizadas do currículo não gerem lacunas falsas diante dos sinônimos do pacote (PR #16).

## [0.2.1] - 2026-12-20

### Adicionado

- Suporte opcional e reforçado a Docker (`Dockerfile`, `docker-compose.yml`, `.dockerignore`), rodando sem root, com `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges` e acesso só local em `127.0.0.1:7433`, além de um teste rápido automático do Docker no CI com Ubuntu (PR #7).

### Modificado

- O workflow do GitHub Actions migrou para ações em Node.js 24 (`actions/checkout@v7`, `astral-sh/setup-uv@v10.4.2`, `gitleaks/gitleaks-action@v3`), com permissão mínima explícita `permissions: contents: read` (PR #9).

### Corrigido

- Os 5 alertas do CodeQL no GitHub foram resolvidos: o filtro de comentários HTML por expressão regular em `sources/linkedin_public.py` deu lugar à leitura do DOM com `Comment` do BeautifulSoup, o `web/server.py` devolve um erro 400 fixo de validação em vez de expor mensagens de exceção, e o `.github/workflows/ci.yml` declara a permissão `contents: read` (PR #9).
- As entidades HTML são decodificadas antes de encurtar o resumo da vaga, para que espaços não separáveis de anúncios reais não apareçam como código nem causem rolagem horizontal no celular (PR #8).
- Importações de currículo ilegíveis, vazias ou sem nada reconhecido são recusadas antes de substituir os dados existentes; PDFs escaneados agora explicam que não há OCR embutido, em vez de receber habilidades padrão (PR #8).

## [0.2.0] - 2026-12-20

### Adicionado

- Arquivos de comunidade para código aberto (`CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE.md`), metadados `[project.urls]` e selos de CI/MIT/Python no README (PR #6).
- Guia de conceito e identidade visual em `docs/DESIGN.md`, com a marca do VagaXcore, o sistema de cores, os ícones e as orientações de tom.
- Banner em arte ASCII com blocos Unicode para `VagaXcore` (8 linhas, 80 colunas, centralizado, com o `X` mais alto), mostrado pelo `vcore doctor` e em `README.md` / `README.en.md`.
- Quatro capturas da interface em `1280x820` (`docs/screenshots/`), geradas com dados 100% fictícios, nos temas claro e escuro.
- Marca original em SVG geométrico, Cromossomo + Núcleo, com licença MIT, `favicon.svg` próprio, ícones de navegação em SVG de traço (no lugar dos emojis) e botão de tema claro/escuro que guarda a escolha (`theme.js`).
- Currículos fictícios em Markdown (`examples/tech-junior/sample_cv.md` e `examples/tech-estagio/sample_cv.md`) para testar o `vcore init --cv` sem preparo.

### Modificado

- `requires-python = ">=3.12"` e `target-version = "py312"` do Ruff foram alinhados, tirando do `uv.lock` a dependência indireta vulnerável `soupsieve 2.10`, para que só a versão corrigida `soupsieve 4.1.6` fique travada (resolve os alertas #1, #2 e #3 do Dependabot).
- O `clientInfo.version` do MCP da Sólides vem automaticamente de `vagaxcore.__version__`.
- O `vcore serve` recarrega com segurança os modelos Jinja (`TEMPLATES_AUTO_RELOAD`) e observa todos os `.py` do pacote (respeitando `--no-reload` e mantendo `debug=False` no Flask).
- O emblema geométrico Cromossomo + Núcleo em SVG foi adotado (`_brand.html.j2` e `favicon.svg`), e a janela e o botão de detalhes do Fit passaram a se chamar **Raio-X do Fit**.
- O projeto, o pacote Python, o comando e o repositório no GitHub mudaram de VagaScore (`vagascore`) para VagaXcore (`vagaxcore`), mantendo o comando curto `vcore`.
- O README ficou mais claro sobre separar sinal de ruído na era dos agentes de IA e passou a documentar a instalação com `uv` / `venv`, com links oficiais.
- A paleta amarela provisória do `styles.css` deu lugar a tons calmos de ardósia e verde-azulado escuros (`#0e151b` / `#14b8a6` no escuro, `#f6f8f9` / `#0f766e` no claro), reservando o verde só para Fit alto e habilidades atendidas.

### Corrigido

- As alterações locais passaram a ter proteção contra CSRF, com `Sec-Fetch-Site: cross-site` e `Origin` diferente, o `sources/employer_page.py` ganhou verificação de IP público por DNS, que recusa em caso de falha, e validação manual de redirecionamentos (no máximo 3), e a lista `BOARD_HOSTS` foi ampliada (PR #4).
- `_classify_track` compara palavras inteiras e dá prioridade a `fullstack`, os sinais de `backend`/`data_ai` em `packs/tech-br.yml` foram refinados, `_format_description` virou uma única passagem de expressão regular sobre o texto escapado, e os resumos dos cartões são cortados no fim de uma palavra, com reticências (PR #2).
- Fontes cuja dependência opcional não está instalada (`python-jobspy`) são puladas com o estado `skipped`, em vez de lançar `RuntimeError` ou gerar alertas falsos de `unavailable`, e o `jobspy` é detectado automaticamente no `vcore init`.
- Os arquivos antigos de cache das fontes (`data/cache/*.json`, preservando `employer_modality.json` e os arquivos da pessoa) são limpos ao rodar o `vcore init` de novo.
- Os locais remotos são padronizados ao juntar duplicatas entre fontes, para que vagas remotas com `location="Remoto"` e `location=""` se juntem e mantenham a `publication_evidence` confirmada.
- Anúncios de `Banco de talentos` (`talent_pool`) ficam abaixo das vagas abertas na ordenação e mostram um selo `Banco de talentos` em `Hoje` e `Vagas`.
- As perguntas opcionais do `vcore init` mostram `[Enter para pular]`, com uma dica inicial, e os nomes de trilhas em PT/EN são padronizados (por exemplo, `segurança`, `appsec`, `dados`, `devops`).
- Os grupos de sinônimos de segurança da informação foram separados (`appsec`, `devsecops`, `pentest`, `soc`, `siem`, `owasp`, `iam`, `cloud security`, `grc`, `resposta a incidentes`, `gestão de vulnerabilidades`), e os títulos de segurança física e do trabalho fora de TI (`segurança do trabalho`, `segurança patrimonial`, `tst`) são excluídos em `packs/tech-br.yml`.
- Os endereços das vagas são limitados a `http://` / `https://` (`safe_http_url` em `pipeline.py`, `server.py` e `candidaturas.html.j2`), e o `sources/employer_page.py` bloqueia endereços de loopback, privados, link-local, multicast, reservados e `.local`/`.internal`.
- Os títulos em PT-BR com parênteses ou no feminino (`Desenvolvedora`, `Desenvolvedor(a)`, `Engenheira`, `Programadora`) são padronizados em `scoring/scorer.py`, `scoring/fit_engine.py` e `packs/tech-br.yml`, para que recebam todos os pontos de área para qualquer pessoa.
- Os `target_roles` de estágio são preenchidos conforme a trilha nas 8 trilhas de Tecnologia (incluindo `security`, `cloud_devops` e `data_ai`) em `onboarding/wizard.py`.
- As dicas de próximo passo do `vcore init` e a orientação do `vcore doctor` quando falta a configuração começam com `uv run`.
- O teste `tests/test_storage_and_lock.py` confere se o arquivo `.lock` existe enquanto o `filelock` está ativo, para passar no `windows-latest` (o `WindowsFileLock` apaga o arquivo ao liberar).

## [0.1.0] - 2026-12-20

### Adicionado

- Base que funciona em mais de um sistema (`Ubuntu 24.04` e `Windows 11`), com `uv`, `filelock`, gravação atômica em UTF-8 com nova tentativa curta no Windows, reinício do servidor em Python puro e agendamento diário nativo (`systemd --user` / Agendador de Tarefas do Windows).
- Onze fontes sem login ou com chave própria (`gupy`, `solides`, `quickin`, `indeed`, `glassdoor`, `catho`, `linkedin_public`, `programathor`, `trampos`, `meuhome` e a opcional `linkedin_posts`, com chave no `.env`), e o ponto de extensão manual `register_source()`.
- Modalidade definida por evidências (`sources/modality.py`), conferência da página do empregador que recusa em caso de falha (`sources/employer_page.py`), acompanhamento cauteloso da data de publicação (`core/freshness.py`) e relatório de cobertura e saúde por fonte (`core/source_health.py`).
- Cálculo do Fit transparente, com regras fixas e ajustado ao nível (`scoring/fit_engine.py`), com os modos `junior`, `internship` (curva invertida) e `mid`, 4 dimensões explicáveis que somam 100 (Requisitos /45, Área /20, Localização /20, Senioridade /15) e selos afirmativos opcionais que não aumentam o Fit.
- Pacote `packs/tech-br.yml` com curadoria em PT/EN e exemplos fictícios de referência (`examples/tech-junior/` e `examples/tech-estagio/`).
- Configuração inicial híbrida pelo terminal (`vcore init`), diagnóstico do ambiente (`vcore doctor`), execução da coleta (`vcore run`) e servidor local (`vcore serve`).
- Servidor Flask reforçado (`127.0.0.1:7433` por padrão, cookie HMAC opcional, limite de tentativas, proteção contra CSRF, cabeçalhos de segurança, gzip, suporte a Tailscale e a acesso só interno) e 4 telas independentes em PT-BR (`Hoje`, `Vagas`, `Candidaturas` com Kanban e calibração empírica do funil, e `Mercado`).
- CI no GitHub Actions (`ubuntu-24.04` e `windows-latest`) com lint, regras de segurança do Bandit, testes unitários, testes rápidos do terminal, verificações contra vazamento de dados, busca de segredos com Gitleaks e `pip-audit`.

### Corrigido

- Termos de estágio amplos demais (`"estágio"`, `"intern"`) saíram de `examples/tech-estagio/config.yml` e de `INTERNSHIP_ROLES` em `onboarding/wizard.py`, para que estágios comerciais fora de Tecnologia não sejam tratados como cargos de Tecnologia; entraram testes para evitar que isso volte.
