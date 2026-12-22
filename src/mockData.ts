import { Book } from "./types";

export const MOCK_BOOKS: Book[] = [
  {
    id: "1",
    title: "O Pequeno Príncipe",
    author: "Antoine de Saint-Exupéry",
    format: "EPUB",
    totalPages: 8,
    currentPage: 1,
    progress: 12,
    coverColor: "from-sky-400 to-indigo-600",
    coverEmoji: "🌟",
    importDate: "2026-07-01",
    lastReadDate: "2026-07-14T15:30:00-07:00",
    fileSize: "1.2 MB",
    isFavorite: true,
    collection: "Favoritos",
    status: "Em Andamento",
    bookmarks: [2, 5],
    notes: [
      {
        id: "n1",
        page: 2,
        text: "As pessoas grandes não compreendem nada sozinhas, e é cansativo para as crianças estar a toda hora lhes dando explicações.",
        comment: "Uma profunda verdade sobre a imaginação infantil.",
        color: "yellow",
        type: "highlight",
        createdAt: "2026-07-14T15:32:00-07:00"
      }
    ],
    content: [
      "Peço perdão às crianças por dedicar este livro a uma pessoa grande. Tenho uma desculpa séria: essa pessoa grande é o melhor amigo que tenho no mundo. Tenho outra desculpa: essa pessoa grande é capaz de compreender todas as coisas, até mesmo os livros para crianças. E tenho ainda uma terceira desculpa: ela mora na França, onde tem fome e frio. Ela bem precisa de consolo. Se todas essas desculpas não bastarem, dedico então este livro à criança que essa pessoa grande já foi. Todas as pessoas grandes foram um dia crianças. (Mas poucas se lembram disso.)",
      "Certa vez, quando eu tinha seis anos, vi uma imagem magnífica num livro sobre a Floresta Virgem, que se chamava 'Histórias Vividas'. Representava uma jiboia engolindo uma fera. Mostrei minha obra-prima às pessoas grandes e perguntei se elas tinham medo dela. Elas me responderam: 'Por que deveríamos ter medo de um chapéu?' Meu desenho não representava um chapéu. Representava uma jiboia digerindo um elefante. Desenhei então o interior da jiboia, para que as pessoas grandes pudessem compreender. Elas sempre têm necessidade de explicações.",
      "As pessoas grandes me aconselharam a deixar de lado os desenhos de jiboias abertas ou fechadas, e a me dedicar de preferência à geografia, à história, ao cálculo e à gramática. Foi assim que abandonei, aos seis anos, uma brilhante carreira de pintor. Eu fora desencorajado pelo insucesso do meu desenho número 1 e do meu desenho número 2. As pessoas grandes não compreendem nada sozinhas, e é cansativo para as crianças estar a toda hora lhes dando explicações.",
      "Tive pois de escolher outra profissão e aprendi a pilotar aviões. Voei por quase todas as partes do mundo. E a geografia, é claro, me serviu de muito. Sabia distinguir, num primeiro olhar, a China do Arizona. Isso é muito útil, se a gente se perde durante a noite. Tive assim, ao longo da vida, muitos contatos com muita gente séria. Vivi muito no meio de pessoas grandes. Vi-as bem de perto. Isso não melhorou muito a minha opinião sobre elas.",
      "Vivi portanto só, sem ninguém com quem pudesse falar de verdade, até que tive uma pane no deserto do Saara, há seis anos. Alguma coisa se quebrara no motor. E como não tinha comigo nem mecânico nem passageiros, preparei-me para realizar, sozinho, um difícil conserto. Era para mim uma questão de vida ou de morte. A água que eu tinha para beber mal dava para oito dias. Na primeira noite, adormeci sobre a areia, a mil milhas de qualquer terra habitada.",
      "Estava mais isolado que um náufrago numa balsa no meio do oceano. Imaginem então a minha surpresa quando, ao despertar do dia, uma vozinha estranha me acordou. Dizia:\n— Por favor... desenha-me um carneiro!\n— O quê?\n— Desenha-me um carneiro...\nFiquei de pé, como atingido por um raio. Esfreguei bem os olhos. Olhei com atenção. E vi um pedacinho de gente inteiramente extraordinário, que me examinava com gravidade.",
      "Não parecia de modo algum perdido, nem morto de fadiga, nem morto de fome, nem morto de sede, nem morto de medo. Não tinha aparência de uma criança perdida no meio do deserto, a mil milhas de qualquer terra habitada. Quando consegui finalmente falar, perguntei-lhe:\n— Mas... que fazes aqui?\nE ele repetiu-me então, muito suavemente, como se fosse uma coisa extremamente séria:\n— Por favor... desenha-me um carneiro...",
      "Como eu nunca havia desenhado um carneiro, refiz para ele um dos dois únicos desenhos que era capaz de fazer: o da jiboia fechada. E fiquei estupefato ao ouvir o garotinho responder:\n— Não! Não! Eu não quero um elefante numa jiboia. A jiboia é muito perigosa, e o elefante ocupa muito espaço. Onde eu moro tudo é muito pequeno. Preciso de um carneiro. Desenha-me um carneiro."
    ]
  },
  {
    id: "2",
    title: "Dom Casmurro",
    author: "Machado de Assis",
    format: "PDF",
    totalPages: 6,
    currentPage: 2,
    progress: 33,
    coverColor: "from-amber-500 to-amber-900",
    coverEmoji: "🎻",
    importDate: "2026-07-05",
    lastReadDate: "2026-07-13T18:20:00-07:00",
    fileSize: "2.4 MB",
    isFavorite: false,
    collection: "Estudos",
    status: "Em Andamento",
    bookmarks: [],
    notes: [],
    content: [
      "Uma noite destas, vindo da cidade para o Engenho Novo, encontrei no trem da Central um rapaz aqui do bairro, que eu conheço de vista e de chapéu. Cumprimentou-me, sentou-se ao pé de mim, falou do tempo, dos partidos, dos congressos, e acabou recitando-me versos. A viagem era longa, e os versos não eram inteiramente maus. Sucedeu, porém, que, como eu estava cansado, fechei os olhos três ou quatro vezes; tanto bastou para que ele interrompesse a leitura e metesse os versos no bolso.",
      "Como não estivesse dormindo, pedi-lhe que continuasse; disse que não. Apontou para o meu livro, que estava aberto nas minhas mãos, e perguntou se eu preferia o seu autor aos versos dele. Respondi que sim, que era um clássico, mas que os versos dele também eram dignos de admiração. O rapaz não me perdoou. No dia seguinte, no escritório de advocacia, apelidou-me de 'Dom Casmurro'. O apelido pegou. Não consultem dicionários. 'Casmurro' não está aqui no sentido que eles lhe dão, mas no que lhe pôs a vulgata de homem calado e metido consigo.",
      "Ora, pois, como eu não tenho outra coisa que fazer, e a lembrança daquele apelido me veio à mente, resolvi escrever este livro. Já que me chamam de Dom Casmurro, serei casmurro nas páginas da minha própria história. Vou contar a minha vida, falar dos meus amores, da minha adolescência, de Capitu... Ah, Capitu! Aqueles olhos de cigana oblíqua e dissimulada. Aquela moça que sabia como me prender em seus encantos desde a nossa mais tenra infância no Rio de Janeiro.",
      "Minha mãe, Dona Glória, queria que eu fosse padre. Era uma promessa que ela fizera antes de eu nascer, após a perda de outro filho. Eu, no entanto, não tinha vocação alguma para o seminário. Só pensava em Capitu, nossa vizinha da rua de Matacavalos. Capitu era forte, decidida, de uma inteligência viva e olhos expressivos. Seu olhar parecia uma ressaca, daqueles mares que arrastam tudo para o fundo, misterioso e belo.",
      "Fomos criados juntos, brincando nos quintais vizinhos, entre os muros antigos revestidos de hera. Nosso amor cresceu sem que percebêssemos, disfarçado de amizade de infância. Mas quando o seminário se aproximou, o medo da separação nos revelou o tamanho desse sentimento. Capitu, mesmo tão jovem, planejava formas de me livrar da promessa de minha mãe, demonstrando uma audácia que eu próprio não possuía.",
      "Este livro é a minha tentativa de reconstruir o passado. Como quem reconstrói uma casa antiga com os tijolos que restaram. É a busca de entender se os meus ciúmes eram justificados ou se foram apenas a criação de uma mente atormentada pela solidão. Foi Capitu infiel com o meu melhor amigo, Escobar? Ou teria sido eu o arquiteto da minha própria ruína emocional?"
    ]
  },
  {
    id: "3",
    title: "A Arte da Guerra",
    author: "Sun Tzu",
    format: "TXT",
    totalPages: 5,
    currentPage: 5,
    progress: 100,
    coverColor: "from-rose-500 to-red-900",
    coverEmoji: "⚔️",
    importDate: "2026-07-08",
    lastReadDate: "2026-07-15T11:00:00-07:00",
    fileSize: "450 KB",
    isFavorite: true,
    collection: "Estratégia",
    status: "Concluído",
    bookmarks: [],
    notes: [
      {
        id: "n2",
        page: 2,
        text: "A suprema arte da guerra é derrotar o inimigo sem lutar.",
        comment: "Princípio fundamental da negociação e diplomacia.",
        color: "green",
        type: "highlight",
        createdAt: "2026-07-15T11:02:00-07:00"
      }
    ],
    content: [
      "Sun Tzu disse: A guerra é de vital importância para o Estado. É o domínio da vida ou da morte, o caminho para a sobrevivência ou a ruína. Portanto, é imperativo que seja estudada com extrema cautela e profundidade. Deve ser analisada em termos de cinco fatores fundamentais, para que se possa comparar as condições de ambos os lados e prever o resultado.",
      "Estes cinco fatores são:\n1. A Lei Moral (que faz com que o povo esteja em completa harmonia com seu governante);\n2. O Céu (as forças da natureza, o frio e o calor, o tempo e as estações);\n3. A Terra (as distâncias, o relevo, a segurança do terreno e os desfiladeiros);\n4. O Comandante (que representa as virtudes da sabedoria, sinceridade, benevolência, coragem e severidade);\n5. A Disciplina (a organização militar, a graduação e o controle dos gastos).\n\nA suprema arte da guerra é derrotar o inimigo sem lutar.",
      "Toda guerra é baseada no engano. Portanto, quando formos capazes de atacar, devemos parecer incapazes; ao utilizarmos nossas forças, devemos parecer inativos; quando estivermos perto, devemos fazer o inimigo acreditar que estamos longe; quando longe, devemos fazê-lo acreditar que estamos perto. Ofereça iscas para atrair o inimigo. Finja desordem e esmague-o.",
      "Se o seu inimigo é de temperamento colérico, procure irritá-lo. Finja ser fraco, para que ele se torne arrogante. Se ele estiver descansando, não lhe dê paz. Se as forças dele estão unidas, separe-as. Ataque-o onde ele estiver despreparado, surja onde você não for esperado. Estas chaves militares, que levam à vitória, não devem ser divulgadas previamente.",
      "Aquele que conhece o inimigo e a si mesmo, não precisa temer o resultado de cem batalhas. Se você se conhece mas não conhece o inimigo, para cada vitória ganha sofrerá também uma derrota. Se você não conhece nem o inimigo nem a si mesmo, perderá todas as batalhas. A vitória pertence àqueles que sabem adaptar suas táticas de acordo com a situação mutável do campo."
    ]
  },
  {
    id: "4",
    title: "Engenharia de Software Moderna",
    author: "Marco Tulio Valente",
    format: "DOCX",
    totalPages: 5,
    currentPage: 1,
    progress: 0,
    coverColor: "from-emerald-500 to-teal-800",
    coverEmoji: "💻",
    importDate: "2026-07-14",
    lastReadDate: "2026-07-14T18:19:20-07:00",
    fileSize: "4.8 MB",
    isFavorite: false,
    collection: "Tecnologia",
    status: "Não Iniciado",
    bookmarks: [],
    notes: [],
    content: [
      "Engenharia de Software é uma área da computação voltada para a especificação, desenvolvimento, manutenção e criação de sistemas de software de alta qualidade, aplicando práticas de engenharia de forma sistemática e escalável. O objetivo central é fornecer produtos de software confiáveis, robustos, fáceis de manter e que atendam às necessidades reais dos usuários dentro do prazo e orçamento acordados.",
      "Os princípios ágeis revolucionaram a forma como criamos software moderno. Em vez de especificações rígidas de centenas de páginas em cascata (Waterfall), as metodologias ágeis propõem desenvolvimento iterativo, ciclos de feedback curtos, equipes autônomas multidisciplinares e foco contínuo na entrega de valor real ao cliente final a cada sprint.",
      "Arquitetura de software de alta qualidade é essencial para a evolução do sistema. Padrões de projeto (Design Patterns) como Singleton, Factory, Observer e princípios de design SOLID ajudam engenheiros de software a escrever códigos desacoplados, fáceis de testar e fáceis de estender à medida que novas regras de negócios surgem nos mercados corporativos.",
      "Testes automatizados não são opcionais em sistemas de nível de produção. Testes unitários garantem o funcionamento isolado das funções de negócio; testes de integração validam a colaboração harmônica entre diferentes módulos ou microsserviços; e testes de ponta a ponta (E2E) emulam o comportamento exato do usuário final na interface.",
      "A cultura DevOps e a integração e entrega contínuas (CI/CD) fecham o ciclo de desenvolvimento de software moderno. Automatizar o build, a execução de testes, as auditorias de segurança e o deploy em nuvem (como Cloud Run ou Kubernetes) reduz a margem de erro humano e possibilita entregas de valor diárias com alta confiabilidade."
    ]
  }
];

export const LEGACY_AVATAR_URLS = [
  "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=120&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=120&auto=format&fit=crop&q=80"
];

const svgAvatar = (content: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${content}</svg>`
  )}`;

export const AVATAR_TEMPLATES = [
  // 1. Short dark wavy hair, light warm skin, slate sweater
  svgAvatar(
    `<rect width="128" height="128" fill="#dbeafe"/>` +
    `<circle cx="64" cy="118" r="42" fill="#334155"/>` +
    `<rect x="55" y="78" width="18" height="20" rx="8" fill="#f1c7a6"/>` +
    `<circle cx="64" cy="57" r="27" fill="#f5cfb0"/>` +
    `<path d="M36 53c0-18 12-29 28-29 17 0 29 11 28 30-5-11-12-16-24-16-14 0-24 6-32 15z" fill="#1e293b"/>` +
    `<path d="M38 46c3-14 14-21 26-21 9 0 17 4 22 10-8-4-16-5-26-2-9 2-17 7-22 13z" fill="#0f172a"/>` +
    `<circle cx="54" cy="58" r="2.7" fill="#1e293b"/>` +
    `<circle cx="74" cy="58" r="2.7" fill="#1e293b"/>` +
    `<path d="M56 69c3.5 3.5 12.5 3.5 16 0" fill="none" stroke="#9a5d47" stroke-width="2.6" stroke-linecap="round"/>`
  ),
  // 2. Curly hair, brown skin, amber hoodie, glasses
  svgAvatar(
    `<rect width="128" height="128" fill="#ccfbf1"/>` +
    `<circle cx="64" cy="119" r="43" fill="#d97706"/>` +
    `<rect x="55" y="78" width="18" height="20" rx="8" fill="#8d5524"/>` +
    `<circle cx="43" cy="39" r="14" fill="#1c1917"/>` +
    `<circle cx="64" cy="31" r="16" fill="#1c1917"/>` +
    `<circle cx="85" cy="39" r="14" fill="#1c1917"/>` +
    `<circle cx="38" cy="52" r="10" fill="#1c1917"/>` +
    `<circle cx="90" cy="52" r="10" fill="#1c1917"/>` +
    `<circle cx="64" cy="58" r="26" fill="#a4693c"/>` +
    `<circle cx="53" cy="58" r="7.5" fill="none" stroke="#1c1917" stroke-width="2.6"/>` +
    `<circle cx="75" cy="58" r="7.5" fill="none" stroke="#1c1917" stroke-width="2.6"/>` +
    `<line x1="60.5" y1="58" x2="67.5" y2="58" stroke="#1c1917" stroke-width="2.6"/>` +
    `<circle cx="53" cy="58" r="2.2" fill="#1c1917"/>` +
    `<circle cx="75" cy="58" r="2.2" fill="#1c1917"/>` +
    `<path d="M57 70c3.5 3 10.5 3 14 0" fill="none" stroke="#5b3219" stroke-width="2.5" stroke-linecap="round"/>`
  ),
  // 3. Long copper hair, fair skin, dark turtleneck
  svgAvatar(
    `<rect width="128" height="128" fill="#ede9fe"/>` +
    `<path d="M31 58c0-22 14-35 33-35s33 13 33 35v36c0 6-6 9-12 6l-5-3v-19H48v19l-5 3c-6 3-12 0-12-6V58z" fill="#9a3412"/>` +
    `<circle cx="64" cy="120" r="42" fill="#1f2937"/>` +
    `<rect x="55" y="79" width="18" height="18" rx="8" fill="#f7d5c0"/>` +
    `<circle cx="64" cy="57" r="26" fill="#fbe0cf"/>` +
    `<path d="M38 51c3-16 14-26 26-26 13 0 24 10 26 27-6-10-16-14-27-14-10 0-19 4-25 13z" fill="#b45309"/>` +
    `<circle cx="54" cy="58" r="2.5" fill="#1f2937"/>` +
    `<circle cx="74" cy="58" r="2.5" fill="#1f2937"/>` +
    `<circle cx="46" cy="64" r="4" fill="#fca5a5" opacity="0.45"/>` +
    `<circle cx="82" cy="64" r="4" fill="#fca5a5" opacity="0.45"/>` +
    `<path d="M56 69c3.5 3.5 12.5 3.5 16 0" fill="none" stroke="#9f5848" stroke-width="2.4" stroke-linecap="round"/>`
  ),
  // 4. Short fade + neat beard, medium tan skin, olive shirt
  svgAvatar(
    `<rect width="128" height="128" fill="#ffedd5"/>` +
    `<circle cx="64" cy="119" r="42" fill="#3f6212"/>` +
    `<rect x="55" y="78" width="18" height="20" rx="8" fill="#c6906a"/>` +
    `<circle cx="64" cy="57" r="26.5" fill="#d9a37a"/>` +
    `<path d="M38 49c0-15 11-26 26-26s26 11 26 26c-3-8-12-13-26-13s-23 5-26 13z" fill="#27272a"/>` +
    `<path d="M39 60c0 16 11 25 25 25s25-9 25-25h-5c-2 11-9 17-20 17s-18-6-20-17z" fill="#27272a" opacity="0.88"/>` +
    `<circle cx="54" cy="56" r="2.6" fill="#18181b"/>` +
    `<circle cx="74" cy="56" r="2.6" fill="#18181b"/>` +
    `<path d="M57 68c3.5 2.6 10.5 2.6 14 0" fill="none" stroke="#7c3e26" stroke-width="2.4" stroke-linecap="round"/>`
  ),
  // 5. High bun, olive skin, navy top, round glasses
  svgAvatar(
    `<rect width="128" height="128" fill="#fce7f3"/>` +
    `<circle cx="64" cy="23" r="14" fill="#1e1b4b"/>` +
    `<circle cx="64" cy="119" r="42" fill="#1e3a8a"/>` +
    `<rect x="55" y="78" width="18" height="20" rx="8" fill="#d4a37f"/>` +
    `<circle cx="64" cy="57" r="26.5" fill="#e2b490"/>` +
    `<path d="M37 54c1-18 12-28 27-28s26 10 27 28c-6-10-16-14-27-14s-21 4-27 14z" fill="#1e1b4b"/>` +
    `<circle cx="53" cy="58" r="7" fill="none" stroke="#312e81" stroke-width="2.4"/>` +
    `<circle cx="75" cy="58" r="7" fill="none" stroke="#312e81" stroke-width="2.4"/>` +
    `<line x1="60" y1="58" x2="68" y2="58" stroke="#312e81" stroke-width="2.4"/>` +
    `<circle cx="53" cy="58" r="2.1" fill="#1e1b4b"/>` +
    `<circle cx="75" cy="58" r="2.1" fill="#1e1b4b"/>` +
    `<path d="M57 70c3.5 3 10.5 3 14 0" fill="none" stroke="#9a5547" stroke-width="2.4" stroke-linecap="round"/>`
  ),
  // 6. Short neat hair, deep skin, coral jacket
  svgAvatar(
    `<rect width="128" height="128" fill="#e0e7ff"/>` +
    `<circle cx="64" cy="119" r="42" fill="#be123c"/>` +
    `<rect x="55" y="78" width="18" height="20" rx="8" fill="#5c3824"/>` +
    `<circle cx="64" cy="57" r="26.5" fill="#6f452d"/>` +
    `<path d="M38 50c0-17 11-27 26-27s26 10 26 27c-3-10-13-15-26-15s-23 5-26 15z" fill="#111827"/>` +
    `<circle cx="54" cy="57" r="2.6" fill="#111827"/>` +
    `<circle cx="74" cy="57" r="2.6" fill="#111827"/>` +
    `<path d="M55 69c4 4 14 4 18 0" fill="none" stroke="#f8fafc" stroke-width="2.8" stroke-linecap="round"/>`
  )
];

export const ACCENT_COLORS = [
  { name: "Liquid Blue", value: "#3b82f6", class: "bg-blue-500 text-white" },
  { name: "Amethyst Purple", value: "#a855f7", class: "bg-purple-500 text-white" },
  { name: "Emerald Teal", value: "#10b981", class: "bg-emerald-500 text-white" },
  { name: "Rose Coral", value: "#f43f5e", class: "bg-rose-500 text-white" },
  { name: "Amber Sunset", value: "#f59e0b", class: "bg-amber-500 text-white" },
  { name: "Cyber Sunset", value: "#ec4899", class: "bg-pink-500 text-white" }
];
