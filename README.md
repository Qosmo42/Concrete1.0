# 🌌 Galáxia em Código

Um "vídeo" feito inteiramente de código: um editor digita JavaScript linha por linha e, a cada trecho concluído, uma galáxia em espiral ganha vida ao lado (estrelas, braços da galáxia, brilho e um planeta em órbita).

![Prévia](docs/preview.png)

O projeto tem duas partes independentes:

| Parte | O que faz | Como usar |
|---|---|---|
| `web/index.html` | Animação que roda direto no navegador, com pausar e reiniciar | Abra o arquivo no navegador |
| `render_video.py` | Gera um **vídeo MP4** (1280×720, ~25 s) quadro a quadro | Veja abaixo |

## Gerar o vídeo

Requisitos: Python 3.9+ e [ffmpeg](https://ffmpeg.org/download.html) instalado e disponível no PATH
(no Windows: `winget install ffmpeg`).

```bash
pip install -r requirements.txt
python render_video.py                      # cria galaxia-em-codigo.mp4
python render_video.py --fps 24 --out meu.mp4
```

### Introdução simulada (opcional)

```bash
python render_video.py --desktop minha-area-de-trabalho.png
```

Adiciona uma abertura em que o mouse abre a busca, digita `cmd` e executa `node galaxia.js`.
**É uma animação desenhada, não uma gravação de tela real**: se publicar o vídeo, deixe isso claro.
Use uma captura sua e revise antes o que aparece nela (nomes de arquivos, pastas, etc.).

## Como funciona

- `Timeline` controla quando cada trecho de código é digitado e quando cada elemento da cena aparece.
- `Scene` desenha o editor (com realce de sintaxe por expressões regulares) e a galáxia: ~2.600 partículas
  em espiral com cor por distância do centro, mistura aditiva de luz e um rastro que decai a cada quadro.
- Os quadros vão direto para o `ffmpeg` por um pipe, sem salvar imagens em disco.

## Ideias para evoluir

- [ ] Trilha sonora gerada por código
- [ ] Formato vertical 9:16 para Stories/Reels
- [ ] Outras linguagens no editor (Python, Rust)
- [ ] Ler o código exibido de um arquivo externo
- [ ] Opção para salvar GIF

## Transparência

Idealizado por **Washington** e desenvolvido com o apoio do Claude (IA da Anthropic).

## Licença

[MIT](LICENSE)
