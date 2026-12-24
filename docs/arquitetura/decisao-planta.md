# Decisão de projeto — planta integrada ao shopping

**Versão da geometria:** 10  
**Data da revisão:** 30/10/2026

## Referência e decisão

A imagem de planta CAD enviada pelo usuário foi usada como referência de organização espacial: baias individuais em fileiras, ilhas centrais, circulação entre as fileiras e acessos laterais. O conceito mais recente do projeto representa o estacionamento no mesmo piso do shopping, com entradas e saídas de pedestres em diferentes posições e dois elevadores. A geometria implementada é uma interpretação original desenhada no código; a imagem de referência não é carregada como fundo nem recebe linhas sobrepostas.

A aparência geral do aplicativo foi mantida: tema escuro, cores e estilo dos boxes. A alteração está no formato e na distribuição do espaço, não na identidade visual da interface.

## Distribuição

| Fileira | Posição/orientação | Códigos | Quantidade |
|---|---|---|---:|
| A | superior, horizontal | A01–A20 | 20 |
| B | ilha central, vertical | B01–B20 | 20 |
| C | face oposta de B, vertical | C01–C20 | 20 |
| D | inferior, horizontal | D01–D20 | 20 |
| E | lateral oeste, horizontal | E01–E07 | 7 |
| F | lateral leste, horizontal | F01–F07 | 7 |
| **Total** | | | **94** |

B/C compõem a ilha dupla central e são as únicas fileiras com boxes verticais, frente a frente, mantendo a circulação entre elas. A e D ficam próximas às circulações superior e inferior. E/F são laterais, com boxes horizontais (mesma orientação de A/D), posicionados em coluna junto às bordas e ligados aos corredores laterais existentes. Não são criadas ruas novas entre as vagas laterais. A validação geométrica faz checagem entre todos os pares de retângulos, e não apenas dentro de cada fileira.

## Acessos e elevadores

A rede inclui seis pontos de acesso/saída para o shopping distribuídos pelo perímetro e dois elevadores representados por círculos azuis em (230, 535) e (1010, 535), deslocados para os círculos indicados pelo usuário. Os pequenos conectores de rua desenhados até os elevadores foram removidos. Os elevadores continuam conectados logicamente ao grafo de pedestres por arestas de acesso não desenhadas como ruas na planta; assim, permanecem opções de origem sem acrescentar pistas visuais. Todos são opções de origem. Cada uma das 94 vagas também é uma opção de origem. Os corredores genéricos não são exibidos como pontos de partida.

## Rede de pedestres

A geometria é separada do grafo. Cada vaga possui um nó `S_<código>` e uma aresta de acesso para o corredor adjacente. Corredores horizontais e laterais se conectam em nós de interseção. Não há arestas passando através de boxes; o percurso é calculado sobre nós e arestas explícitos.

## Estados

A planta não possui categoria nem reserva. Estados permitidos: livre, ocupada e bloqueada. Vaga legada reservada/desconhecida migra para bloqueada, para evitar liberá-la silenciosamente.

## Prévia

A prévia editável SVG e a imagem PNG são geradas a partir da mesma `SPOT_DEFINITIONS` utilizada pelo programa:

- `planta-atual.svg`
- `planta-atual.png`

Para regenerar: `py -3 scripts/generate_layout_preview.py`.

## Migração

A versão 10 da geometria confere os 94 códigos, coordenadas, orientações e ligações. A versão 2.1 da apresentação remove apenas os segmentos de rua visíveis junto aos elevadores e altera a política de interação da cena; não exige migração do SQLite. Os elevadores permanecem em (230, 535) e (1010, 535); os conectores visuais até eles são removidos, mas as arestas lógicas do grafo de pedestres são mantidas para que continuem opções de origem. As barras verticais internas em x=270 e x=950 são removidas. As vagas E/F passam a ter orientação horizontal. Reposiciona vagas existentes, insere faltantes como livres, preserva estados válidos e o veículo ativo e reconstrói a rede. Bloqueios manuais de trechos legados são removidos porque a área do operador não oferece mais gestão de corredores. Faça backup de `%LOCALAPPDATA%\ParkFlow` antes da migração.
