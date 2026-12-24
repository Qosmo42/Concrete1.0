# torrscan

Analisador de segurança estático e offline para arquivos `.torrent`, com
auditoria de trackers, TUI interativa por padrão e consulta opcional ao
VirusTotal (apenas hashes).

## Instalação

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e .
```

A instalação padrão já inclui o `textual`, necessário para a TUI. Para
desenvolvimento (testes e lint), use `pip install -e ".[dev]"`. O CLI continua
funcionando normalmente em terminais não interativos ou se o `textual` não
estiver disponível.

## Uso

Com o ambiente virtual ativado:

```powershell
torrscan                          # abre a TUI por padrão (seletor de .torrent)
torrscan .\arquivo.torrent        # análise direta no CLI
torrscan .\arquivo.torrent --json
torrscan --tui .\pasta            # abre a TUI já na pasta informada
torrscan .\arquivo.torrent --cli  # força o modo CLI clássico
```

Sem ativar o `.venv` (por exemplo, em uma aba nova do PowerShell), use o
executável diretamente:

```powershell
.\.venv\Scripts\torrscan.exe .\arquivo.torrent
.\.venv\Scripts\torrscan.exe .\arquivo.torrent --json
.\.venv\Scripts\torrscan.exe .\arquivo.torrent --strict-offline
```

`torrscan` sem caminho abre a TUI por padrão quando há terminal interativo
(TTY). Informar um caminho executa a análise direta no CLI, a menos que `--tui`
seja usado. `--cli`/`--no-tui` força o CLI clássico e `--json` sempre usa o CLI,
nunca a TUI.

### TUI

- Seletor: descobre automaticamente `.torrent` na pasta atual e em
  `~/Downloads` (busca rasa), ordenados do mais recente para o mais antigo.
  Com a lista vazia, exibe um estado amigável e foca o campo rápido para colar
  ou informar um caminho (arquivo ou pasta).
- Resultado: o topo mostra o bloco **Resumo + Veredito** com nome do release,
  tamanho total, quantidade de arquivos, categoria inferida (filme/série,
  jogo, software, áudio, imagem / sistema ou outro), trackers principais e o
  veredito
  (`SEGURO` / `ATENÇÃO` / `PERIGO`) com o motivo principal em uma linha,
  destacando executáveis/scripts suspeitos.

### Atalhos da TUI

- Seletor de arquivos: `r` atualiza, `d` abre Downloads, `c` volta à pasta
  atual, `p` foca o campo de caminho, `/` foca a busca, `Esc` volta à lista,
  `Enter` seleciona e `q` sai.
- Resultado: `Esc`/`b` volta ao seletor, `r` re-escaneia e `q` sai propagando o
  exit code da análise (`0`-`3`).

### Fallbacks

- Sem TTY (entrada/saída redirecionadas ou não interativas): se um caminho foi
  informado, o torrscan avisa e cai automaticamente na análise CLI; sem caminho,
  retorna erro de uso com exit code `3`.
- Sem o pacote `textual` disponível: mesmo comportamento de fallback para o
  CLI; com `--tui` e sem caminho, retorna erro de uso com exit code `3`.
- `--json` ignora `--tui` e mantém a saída JSON determinística.

### Modos

- `strict-offline` (padrão): apenas análise local, sem acesso à rede. A flag
  `--strict-offline` é mantida por compatibilidade e é incompatível com `--vt`.
- `vt`: consulta opcional ao VirusTotal usando somente os hashes do torrent
  (requer `VT_API_KEY`; implica acesso à rede).

### Saída JSON

`--json` emite um relatório determinístico, ordenado e ASCII-safe, com o
caminho completo dos arquivos (sem truncamento visual do Rich), `version`,
`ok`, `risk_level`/`exit_code` e `findings`. Use-o para automação.

### Códigos de saída

- `0`: `SEGURO`
- `1`: `ATENÇÃO`
- `2`: `ALTO_RISCO`
- `3`: erro de uso, leitura ou interpretação

## Desenvolvimento

```powershell
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m pytest -q
```
