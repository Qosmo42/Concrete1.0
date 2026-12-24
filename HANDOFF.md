# HANDOFF — torrscan (v0.3.0)

## Etapa 1 da v0.4.0

- `textual` passou para as dependências principais; o extra opcional `tui` foi
  removido, então `pip install -e .` já habilita a TUI por padrão.
- Comportamento sem argumentos preservado: abre a TUI quando há TTY; sem TTY ou
  sem `textual`, retorna erro de uso com exit code `3` (e, com caminho, cai na
  análise CLI).
- `--json`, `--strict-offline`, `--vt` e exit codes `0`-`3` mantidos.

## Etapa 2 da v0.4.0

- `ResultScreen`: bloco **Resumo + Veredito** no topo com nome do release,
  tamanho formatado, total de arquivos, categoria inferida (`filme/série`,
  `jogo`, `software`, `áudio`, `imagem / sistema`, `outro`), trackers
  principais e badge `SEGURO`/`ATENÇÃO`/`PERIGO` com motivo principal em uma
  linha, destacando executáveis/scripts suspeitos. O painel de avaliação de
  segurança alinha `Score`, `Barra`, `Nível` e `Exit` na mesma coluna.
- `SelectorScreen`: descoberta automática e rasa de `.torrent` na pasta atual
  e em `~/Downloads`, ordenada por data de modificação decrescente e sem
  duplicatas; estado vazio amigável e campo rápido para colar/informar um
  caminho de arquivo ou pasta.
- Testes adicionados para descoberta, pasta vazia, caminho rápido, torrent
  seguro, imagem de disco (`ATENÇÃO`), executável (`PERIGO`), categorias e
  metadados do bloco de veredito; fallbacks sem TTY e flags da CLI seguem
  cobertos pela suíte existente.

## Etapa 3 da v0.4.0

- `.github/workflows/release-windows.yml`: disparado por tags `v*` e
  `workflow_dispatch` (input opcional `tag`), compila `dist/torrscan.exe`
  autossuficiente no Windows com PyInstaller, embutindo `textual`, `rich`,
  `bencodepy`, a TUI (`torrscan.tui`) e o tema
  `torrscan/tui/styles/main.tcss`.
- Smoke test antes da publicação: executa `torrscan.exe --help` (confirma
  `--json`, `--strict-offline` e `--vt`), escaneia um `.torrent` offline com
  `--json` e `--strict-offline` (exit code `0`) e valida exit code `3` para
  arquivo inexistente.
- Checksum SHA-256 gerado no formato `sha256sum` em
  `dist/torrscan.exe.sha256` e anexado à GitHub Release junto com
  `torrscan.exe`. `--json`, `--strict-offline`, `--vt` e exit codes `0`-`3`
  permanecem inalterados no binário congelado.
- Artefato esperado na release **v0.4.0** (Windows x64):
  - `torrscan.exe` — executável autocontido, sem necessidade de Python.
  - `torrscan.exe.sha256` — contém `<sha256>  torrscan.exe`; o valor também
    aparece no corpo da release e deve ser usado como `InstallerSha256`.
- Identificador winget: **`torrscan.torrscan`**.
  - `InstallerUrl`: URL do asset `torrscan.exe` da release `v0.4.0`.
  - `InstallerSha256`: extrair de `torrscan.exe.sha256` publicado na mesma
    release (o hash só é conhecido após o build do workflow; não reutilizar
    hashes de builds locais).
  - `Architecture`: `x64`; `InstallerType`: `exe`/`portable`.

## Estado atual

Release **v0.3.0** publicado com a TUI interativa integrada e a TUI como
comportamento padrão ao executar `torrscan` sem caminho. Validação local:
`ruff check .` limpo e `pytest -q` com **130 testes passando**.

- `torrscan/parser.py`: leitura segura de `.torrent` (limite configurável, leitura limitada a `max_size + 1`), validação estrita de bencode, extração de metadados, `info_hash` v1/v2, híbrido/BEP 52 e sinalização de caminhos suspeitos (`..`, drive letters, absolutos/UNC).
- `torrscan/rules.py`: triagem estática determinística (executáveis, scripts, imagens de disco, extensão dupla, RTLO, controles bidi, sufixos `.`/espaço e contexto mídia + executável/script), score 0–100 e risco `SEGURO`/`ATENÇÃO`/`ALTO_RISCO`.
- `torrscan/reporter.py`: saída rich compacta (80–100 colunas), badge de risco, tabela com caminhos truncados e saída `--json` ordenada/ASCII-safe. Texto rich é imune a markup vindo do torrent.
- `torrscan/cli.py`: análise estática e strict-offline por padrão, `--json`, `--max-bytes`, `--vt` (opcional, apenas hashes), `--strict-offline` (compatibilidade), `--tui`, `--cli`/`--no-tui`, `--version`; exit codes `0/1/2/3`.
- `torrscan/tui/`: `SelectorScreen`, `ResultScreen`, `TorrscanApp` e tema em `styles/main.tcss`; espelha o reporter do CLI e propaga o exit code real da análise.
- `tests/`: parser, regras, CLI, reporter e TUI, incluindo fallbacks sem TTY/textual, caminhos Windows (UNC/drive), arquivo inexistente, diretório, bencode corrompido, limites de tamanho, markup e consistência texto × JSON.

## Entrega v0.3.0

- Merge do **PR #2** (`07ede9e`, branch `feat/v0.3-tui`) na `main`, com TUI interativa, extra opcional `tui` (`textual>=0.80`), flag `--tui` e reporter alinhado.
- Tag/release **`v0.3.0`** criada em `07ede9e` (`feat: release v0.3.0 with interactive TUI and aligned reporter`).
- Ajuste posterior no **PR #3** (`99c6dea`, commit `ad53742`): `torrscan` sem caminho passa a abrir a TUI por padrão; com caminho, a análise CLI continua padrão; `--json` nunca abre a TUI; `--cli`/`--no-tui` forçam o CLI clássico.
- Fallbacks seguros: sem TTY ou sem `textual`, com caminho informado o CLI assume a análise com aviso; sem caminho, retorna erro de uso (exit code `3`).
- Atalhos: seletor (`r`, `d`, `c`, `/`, `Esc`, `Enter`, `q`) e resultado (`Esc`/`b`, `r`, `q`).
- `pyproject.toml` e `torrscan.__version__` alinhados em `0.3.0`.
- Validação: `ruff check .` limpo e `pytest -q` → `130 passed`.

## Achados da auditoria corrigidos

- Leitura de arquivo agora usa `read(max_size + 1)` para evitar consumo excessivo em caso de crescimento após `stat`.
- Células rich (regra, caminho, motivo) convertidas para `Text`, evitando interpretação de markup em nomes maliciosos.
- Relatórios de erro alinhados: rich exibe apenas `ERRO`; JSON retorna `ok: false`, `risk_level: null`, `torrent: null` e `findings: []`.
- `scan_meta` incluído no bloco de tratamento de erros da CLI para garantir exit code `3` em falhas inesperadas.
- Cobertura adicionada para caminhos UNC/drive do Windows, arquivo inexistente/diretório e divergências texto × JSON.

## Limitações conhecidas

- Análise apenas estática dos metadados; não valida conteúdo, `pieces`, assinaturas ou reputação.
- O layout rich trunca visualmente caminhos longos (o JSON preserva o caminho completo).
- A TUI requer terminal interativo (TTY); fora disso há fallback para o CLI.
- Sem cache, configuração persistente ou internacionalização.

## Próximos passos

1. Manter a paridade entre `ResultScreen` e o reporter do CLI ao adicionar novos achados.
2. Avaliar cache local opcional para consultas `--vt` e testes de timeout/429 já cobertos por mocks.
3. Atualizar `--help`, README e este HANDOFF a cada release.

## Comandos

```powershell
pip install -e ".[dev]"
pytest -q
ruff check .
```
