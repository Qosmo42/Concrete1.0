import type { GameId } from '../types';

export interface RuleSection {
  heading: string;
  items: string[];
}

export const HOW_TO_PLAY: Record<GameId, { intro: string; sections: RuleSection[] }> = {
  chess: {
    intro: 'O objetivo é dar xeque-mate no Rei adversário, deixando-o sob ataque sem nenhuma fuga legal.',
    sections: [
      {
        heading: 'Movimento das peças',
        items: [
          'Peão avança 1 casa (ou 2 no primeiro lance) e captura 1 casa na diagonal.',
          'Torre anda em linha reta na horizontal ou vertical; Bispo anda nas diagonais.',
          'Cavalo anda em "L" (2 casas + 1 casa) e é a única peça que salta sobre outras.',
          'Rainha combina Torre e Bispo; Rei move 1 casa em qualquer direção segura.',
        ],
      },
      {
        heading: 'Lances especiais incluídos',
        items: [
          'Roque: mova o Rei 2 casas em direção à Torre (quando nenhum dos dois se moveu e não há xeque).',
          'En Passant: capture um peão inimigo que acabou de avançar 2 casas ao lado do seu.',
          'Promoção: ao chegar na última fileira, escolha entre Rainha, Torre, Bispo ou Cavalo.',
        ],
      },
    ],
  },
  checkers: {
    intro: 'Vence quem capturar todas as peças do adversário ou deixá-lo sem nenhum movimento legal.',
    sections: [
      {
        heading: 'Damas Brasileiras (padrão)',
        items: [
          'As pedras andam 1 casa na diagonal para frente e capturam pulando tanto para frente quanto para trás.',
          'Captura obrigatória e Lei da Maioria: se houver mais de uma sequência de captura, é obrigatório escolher a que captura o maior número de peças.',
          'A pedra só vira Dama se terminar a jogada na última fileira (passar por ela durante uma captura múltipla não promove).',
        ],
      },
      {
        heading: 'Dama voadora',
        items: [
          'A Dama pode deslizar quantas casas livres quiser na diagonal e capturar à distância.',
          'Em capturas múltiplas, toque em cada destino da sequência até concluir a jogada.',
          'Você pode ajustar essas regras antes de iniciar a partida.',
        ],
      },
    ],
  },
  ludo: {
    intro: 'Leve seus 4 peões da base, dê a volta completa no tabuleiro e chegue ao triângulo central antes dos outros jogadores.',
    sections: [
      {
        heading: 'Como avançar',
        items: [
          'Role o dado no seu turno. Por padrão, tire 6 para tirar um peão da base (configurável para 1 ou 6).',
          'Tirar 6 dá uma jogada extra — mas tirar três 6 seguidos faz você perder a vez.',
          'Ao cair exatamente em uma casa com um peão adversário fora das zonas seguras, você o envia de volta à base e ganha uma rolagem bônus.',
        ],
      },
      {
        heading: 'Casas seguras e chegada',
        items: [
          'As casas de saída coloridas e as casas marcadas com estrela protegem os peões contra captura.',
          'Na reta final da sua cor ninguém pode entrar nem capturar seus peões.',
          'Por padrão, é preciso tirar o número exato no dado para entrar no centro.',
        ],
      },
    ],
  },
  trilha: {
    intro: 'Forme alinhamentos de 3 peças ("trilhas") para remover peças adversárias até o oponente ficar com apenas 2 peças ou sem jogadas.',
    sections: [
      {
        heading: 'As 3 fases do jogo',
        items: [
          'Fase 1 (Colocação): alterne colocando suas 9 peças (ou 12 na variante com diagonais) em qualquer ponto livre.',
          'Fase 2 (Movimento): deslize uma peça sua para um ponto vizinho vazio ligado por uma linha.',
          'Fase 3 (Voo): quando restarem exatamente 3 peças suas, você pode saltar para qualquer ponto livre do tabuleiro.',
        ],
      },
      {
        heading: 'Formando uma Trilha',
        items: [
          'Ao alinhar 3 peças suas em uma mesma linha, escolha uma peça do adversário para remover.',
          'Peças que já fazem parte de uma trilha adversária ficam protegidas — você só pode removê-las se todas as peças dele estiverem em trilhas.',
        ],
      },
    ],
  },
};
