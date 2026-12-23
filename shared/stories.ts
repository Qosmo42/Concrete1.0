export const languages = ["en", "de", "ru", "uk", "es"] as const;
export type Lang = (typeof languages)[number];
export const line = (
  en: string,
  de: string,
  ru: string,
  uk: string,
  es: string,
) => ({ en, de, ru, uk, es });
export const cast = [
  {
    id: "nyla",
    name: "Nyla",
    genre: line("Mystery", "Rätsel", "Тайна", "Таємниця", "Misterio"),
    role: line(
      "Keeper of a bookshop that moves at dusk",
      "Ihr Buchladen wandert in der Dämmerung",
      "Её книжный магазин переезжает в сумерках",
      "Власниця книгарні, що мандрує в сутінках",
      "Su librería cambia de lugar al anochecer",
    ),
    stats: [750, 90, 100, 95],
    opening: line(
      "Welcome back. Funny, you haven’t been here yet. Your name is in the ledger twice. Shall we open it or follow the stairs?",
      "Willkommen zurück. Seltsam, du warst noch nie hier. Dein Name steht zweimal im Buch. Aufschlagen oder die Treppe nehmen?",
      "С возвращением! Странно, ты здесь впервые, а твоё имя дважды в книге. Откроем её или пойдём по лестнице?",
      "З поверненням! Дивно, ти тут уперше, а твоє ім’я вже двічі в книзі. Розгорнемо її чи підемо сходами?",
      "¡Has vuelto! Qué raro, nunca habías estado aquí y tu nombre aparece dos veces en el registro. ¿Lo abrimos o subimos la escalera?",
    ),
    choices: [
      line(
        "Open the ledger",
        "Buch öffnen",
        "Открыть книгу",
        "Розгорнути книгу",
        "Abrir el registro",
      ),
      line(
        "Take the stairs",
        "Treppe nehmen",
        "Подняться по лестнице",
        "Піти сходами",
        "Subir la escalera",
      ),
    ],
    branches: [
      line(
        "The ink is still wet. Look at the date next to your name. Tomorrow, at closing time. Someone has reserved the last page for you.",
        "Die Tinte ist noch nass. Neben deinem Namen steht das Datum von morgen, kurz vor Ladenschluss. Jemand hält die letzte Seite für dich frei.",
        "Чернила ещё влажные. У твоего имени завтрашняя дата, перед самым закрытием. Кто-то оставил тебе последнюю страницу.",
        "Чорнило ще вологе. Біля твого імені стоїть завтрашня дата й час закриття. Хтось залишив тобі останню сторінку.",
        "La tinta sigue húmeda. Mira la fecha junto a tu nombre. Mañana, a la hora de cerrar. Alguien te ha reservado la última página.",
      ),
      line(
        "Careful on the third step. It creaks in Morse code. Tonight it keeps spelling out the title of a book I burned ten years ago.",
        "Vorsicht auf der dritten Stufe. Sie knarrt im Morsecode. Heute buchstabiert sie den Titel eines Buchs, das ich vor zehn Jahren verbrannt habe.",
        "Третья ступенька скрипит азбукой Морзе. Сегодня она повторяет название книги, которую я сожгла десять лет назад.",
        "Обережно з третьою сходинкою. Вона скрипить азбукою Морзе. Сьогодні повторює назву книги, яку я спалила десять років тому.",
        "Cuidado con el tercer escalón. Cruje en código morse. Esta noche repite el título de un libro que quemé hace diez años.",
      ),
    ],
    end: line(
      "A brass key has slipped out of the binding. I know that lock. It belongs to the front door of our old shop, three cities away.",
      "Ein Messingschlüssel fällt aus dem Einband. Ich kenne das Schloss. Es gehört zu unserem alten Laden, drei Städte weiter.",
      "Из переплёта выпал латунный ключ. Узнаю его! Он от старой лавки в трёх городах отсюда.",
      "З палітурки випав латунний ключ. Я знаю цей замок. Він на дверях нашої старої крамниці за три міста звідси.",
      "Ha caído una llave de latón del lomo. Conozco esa cerradura. Es la de nuestra vieja tienda, tres ciudades más allá.",
    ),
  },
  {
    id: "dante",
    name: "Dante",
    genre: line("Adventure", "Abenteuer", "Приключение", "Пригода", "Aventura"),
    role: line(
      "A rider with one last delivery",
      "Ein Kurier mit einer letzten Lieferung",
      "Курьер с последней посылкой",
      "Кур’єр з останньою посилкою",
      "Un motorista y su último envío",
    ),
    stats: [3200, 330, 75, 82],
    opening: line(
      "Here, take my spare helmet. We’ve got one parcel and ten minutes of daylight. Coast road or tunnel?",
      "Hier, mein zweiter Helm. Ein Paket und zehn Minuten Tageslicht. Küstenstraße oder Tunnel?",
      "Держи запасной шлем. Одна посылка и десять минут до заката. Побережье или тоннель?",
      "Тримай запасний шолом. У нас одна посилка і десять хвилин до темряви. Узбережжям чи тунелем?",
      "Toma mi casco de repuesto. Nos queda un paquete y diez minutos de luz. ¿Por la costa o por el túnel?",
    ),
    choices: [
      line(
        "Coast road",
        "Küstenstraße",
        "Побережье",
        "Узбережжям",
        "Por la costa",
      ),
      line("Tunnel", "Tunnel", "Тоннель", "Тунелем", "Por el túnel"),
    ],
    branches: [
      line(
        "Salt on the visor already. See those flashes from the lighthouse? Three short, one long. The parcel is blinking in time.",
        "Schon Salz auf dem Visier. Siehst du den Leuchtturm? Dreimal kurz, einmal lang. Das Paket blinkt im Takt.",
        "На визоре уже соль. Видишь, как мигает маяк? Три коротких, один длинный. Посылка мигает в такт.",
        "На склі вже сіль. Бачиш спалахи маяка? Три короткі й один довгий. Посилка блимає в такт.",
        "Ya hay sal en la visera. ¿Ves los destellos del faro? Tres cortos y uno largo. El paquete parpadea al mismo ritmo.",
      ),
      line(
        "The engine goes quiet halfway through. We’re still moving. Look at the walls. Those are stars, not lights.",
        "Auf halber Strecke verstummt der Motor. Wir fahren weiter. Schau an die Wand. Das sind Sterne, keine Lampen.",
        "На полпути мотор затих, а мы едем дальше. На стенах звёзды. Настоящие, представляешь?",
        "Посеред тунелю двигун стихає. Ми їдемо далі. Поглянь на стіни. Це ж зорі!",
        "El motor se apaga a mitad del túnel. Seguimos avanzando. Mira las paredes. ¡Son estrellas!",
      ),
    ],
    end: line(
      "We made it with a minute to spare. The address is right, but the name on the mailbox is mine. You open it.",
      "Eine Minute übrig. Die Adresse stimmt, aber auf dem Briefkasten steht mein Name. Mach du ihn auf.",
      "Успели за минуту до заката. Адрес верный, но на почтовом ящике моё имя. Открывай ты.",
      "Встигли за хвилину до темряви. Адреса правильна, але на скриньці моє ім’я. Відкривай ти.",
      "Nos sobra un minuto. La dirección es correcta, pero el buzón lleva mi nombre. Ábrelo tú.",
    ),
  },
  {
    id: "selene",
    name: "Selene",
    genre: line("Music", "Musik", "Музыка", "Музика", "Música"),
    role: line(
      "A jazz singer who hears tomorrow",
      "Sie hört schon heute den Jazz von morgen",
      "Джазовая певица, которая слышит будущее",
      "Джазова співачка, яка чує завтрашній день",
      "Una cantante de jazz que oye el mañana",
    ),
    stats: [9100, 1030, 48, 55],
    opening: line(
      "The band left an hour ago, but the piano is playing our encore. Should I sing along or lift the lid?",
      "Die Band ist seit einer Stunde weg, doch das Klavier spielt unsere Zugabe. Mitsingen oder den Deckel öffnen?",
      "Музыканты ушли час назад, а рояль играет на бис. Спеть или поднять крышку?",
      "Музиканти пішли годину тому, а рояль грає наш номер на біс. Заспівати чи підняти кришку?",
      "La banda se fue hace una hora, pero el piano está tocando nuestro bis. ¿Canto o levanto la tapa?",
    ),
    choices: [
      line("Sing along", "Mitsingen", "Спеть", "Заспівати", "Cantar"),
      line(
        "Lift the lid",
        "Deckel öffnen",
        "Поднять крышку",
        "Підняти кришку",
        "Levantar la tapa",
      ),
    ],
    branches: [
      line(
        "I start on a low note and a hundred voices answer. Every seat in the club is empty. Can you pick out your voice?",
        "Ich beginne tief. Hundert Stimmen antworten, obwohl der Saal leer ist. Hörst du deine eigene heraus?",
        "Я беру низкую ноту. Сотня голосов отвечает из пустого зала. Узнаёшь свой?",
        "Беру низьку ноту, і мені відповідають сто голосів. Усі місця в клубі порожні. Чуєш свій голос?",
        "Entono una nota grave y me contestan cien voces. Todas las sillas están vacías. ¿Reconoces tu voz?",
      ),
      line(
        "A little reel of tape turns between the strings. It says Friday, live at midnight. Today is Thursday.",
        "Zwischen den Saiten läuft ein Tonband. Freitag, live um Mitternacht. Heute ist Donnerstag.",
        "Между струнами крутится плёнка. На ней написано «Пятница, живой концерт в полночь». Сегодня четверг.",
        "Між струнами крутиться котушка плівки з написом «П’ятниця, наживо опівночі». Сьогодні четвер.",
        "Entre las cuerdas gira una cinta. Dice «Viernes, en directo a medianoche». Hoy es jueves.",
      ),
    ],
    end: line(
      "The last chord fades. There’s a new name on tomorrow’s bill, right below mine. How do you feel about a duet?",
      "Der letzte Akkord verklingt. Morgen steht noch ein Name unter meinem. Lust auf ein Duett?",
      "Последний аккорд затихает. На завтрашней афише под моим именем появилось ещё одно. Как насчёт дуэта?",
      "Останній акорд стихає. На завтрашній афіші під моїм ім’ям з’явилося нове. Як щодо дуету?",
      "Se apaga el último acorde. En el cartel de mañana hay otro nombre bajo el mío. ¿Qué te parece un dúo?",
    ),
  },
  {
    id: "jin",
    name: "Jin",
    genre: line("Fantasy", "Fantasy", "Фэнтези", "Фентезі", "Fantasía"),
    role: line(
      "An alchemist trading in memories",
      "Ein Alchemist, der mit Erinnerungen handelt",
      "Алхимик, торгующий воспоминаниями",
      "Алхімік, що торгує спогадами",
      "Un alquimista que comercia con recuerdos",
    ),
    stats: [600, 72, 48, 43],
    opening: line(
      "One vial holds a forgotten summer. The other holds a promise. Which do you want to examine?",
      "Ein Fläschchen enthält einen vergessenen Sommer, das andere ein Versprechen. Was untersuchen wir?",
      "В одном флаконе забытое лето. В другом обещание. Что исследуем?",
      "В одному флаконі забуте літо. В іншому обіцянка. Що дослідимо?",
      "Un frasco guarda un verano olvidado. El otro, una promesa. ¿Cuál quieres examinar?",
    ),
    choices: [
      line("Summer", "Sommer", "Лето", "Літо", "Verano"),
      line("Promise", "Versprechen", "Обещание", "Обіцянка", "Promesa"),
    ],
    branches: [
      line(
        "Warm rain beads on the glass. I can smell peaches and hear a train. Tell me, have you been to this station before?",
        "Warmer Regen perlt am Glas. Ich rieche Pfirsiche und höre einen Zug. Kennst du diesen Bahnhof?",
        "На стекле тёплый дождь. Пахнет персиками, слышен поезд. Тебе знаком этот вокзал?",
        "На склі краплі теплого дощу. Пахне персиками, чути потяг. Ця станція тобі знайома?",
        "La lluvia tibia empaña el cristal. Huele a melocotón y oigo un tren. ¿Conoces esta estación?",
      ),
      line(
        "The cork won’t move. A promise can only be opened by the person who made it. Try your hand.",
        "Der Korken sitzt fest. Nur wer das Versprechen gab, kann es öffnen. Versuch es.",
        "Пробка не поддаётся. Открыть может лишь тот, кто дал обещание. Попробуешь?",
        "Корок застряг. Обіцянку може відкрити лише той, хто її дав. Спробуй.",
        "El tapón no se mueve. Solo quien hizo la promesa puede abrirla. Prueba tú.",
      ),
    ],
    end: line(
      "The labels have switched places. I think these memories belong together. Shall we return them to their owner?",
      "Die Etiketten haben die Plätze getauscht. Diese Erinnerungen gehören zusammen. Bringen wir sie zurück?",
      "Этикетки поменялись местами. Похоже, воспоминания связаны. Вернём их хозяину?",
      "Етикетки помінялися місцями. Здається, ці спогади пов’язані. Повернемо їх власнику?",
      "Las etiquetas se han intercambiado. Creo que estos recuerdos van juntos. ¿Se los devolvemos a su dueño?",
    ),
  },
  {
    id: "zoe",
    name: "Zoe",
    genre: line(
      "Street art",
      "Streetart",
      "Стрит-арт",
      "Стріт-арт",
      "Arte urbano",
    ),
    role: line(
      "Her murals open secret shortcuts",
      "Ihre Wandbilder öffnen geheime Wege",
      "Её рисунки открывают тайные проходы",
      "Її мурали відкривають таємні проходи",
      "Sus murales abren atajos secretos",
    ),
    stats: [340, 23, 39, 26],
    opening: line(
      "I drew two exits on this wall. One leads to a rooftop, one to a beach. Pick fast, the paint is drying.",
      "Ich habe zwei Ausgänge gemalt. Einer führt aufs Dach, einer zum Strand. Schnell, die Farbe trocknet!",
      "Я нарисовала два выхода. Один на крышу, второй на пляж. Скорее, краска сохнет!",
      "Я намалювала два виходи. Один веде на дах, інший на пляж. Швидше, фарба сохне!",
      "Pinté dos salidas en la pared. Una da a una azotea y la otra a la playa. ¡Date prisa, se seca la pintura!",
    ),
    choices: [
      line("Rooftop", "Dach", "Крыша", "На дах", "Azotea"),
      line("Beach", "Strand", "Пляж", "На пляж", "Playa"),
    ],
    branches: [
      line(
        "Look down. From up here, the alleys spell my signature. Who finished the painting while we were climbing?",
        "Schau runter. Die Gassen bilden meine Signatur. Wer hat das Bild fertig gemalt, während wir geklettert sind?",
        "Смотри вниз. Переулки складываются в мою подпись. Кто закончил рисунок, пока мы поднимались?",
        "Глянь униз. Провулки складаються в мій підпис. Хто закінчив малюнок, поки ми підіймалися?",
        "Mira abajo. Desde aquí las calles dibujan mi firma. ¿Quién acabó el mural mientras subíamos?",
      ),
      line(
        "Sand in my sneakers, excellent. The waves are washing the color off the sky. Quick, pass the blue!",
        "Sand in den Schuhen, prima. Die Wellen waschen die Farbe vom Himmel. Gib mir schnell das Blau!",
        "В кедах песок, отлично. Волны смывают краску с неба. Быстрее, передай синюю!",
        "Чудово, у кедах пісок. Хвилі змивають фарбу з неба. Швидше, дай синю!",
        "Arena en las zapatillas, genial. Las olas borran el color del cielo. ¡Rápido, pásame el azul!",
      ),
    ],
    end: line(
      "One blank wall left, one can of paint. Your turn to make a door. Where are we going?",
      "Eine leere Wand, eine Dose Farbe. Jetzt malst du eine Tür. Wohin geht’s?",
      "Осталась одна чистая стена и баллончик краски. Твоя очередь рисовать дверь. Куда идём?",
      "Одна чиста стіна, один балончик фарби. Тепер ти малюєш двері. Куди йдемо?",
      "Queda una pared en blanco y un bote de pintura. Te toca dibujar una puerta. ¿Adónde vamos?",
    ),
  },
  {
    id: "max",
    name: "Max",
    genre: line(
      "Sci-fi",
      "Sci-Fi",
      "Фантастика",
      "Наукова фантастика",
      "Ciencia ficción",
    ),
    role: line(
      "A mechanic building a clock for Mars",
      "Ein Mechaniker baut eine Uhr für den Mars",
      "Механик, собирающий часы для Марса",
      "Механік, який будує годинник для Марса",
      "Un mecánico que fabrica un reloj para Marte",
    ),
    stats: [150, 27, 17, 14],
    opening: line(
      "The prototype gains a day every hour. Do we cut the power or let it run?",
      "Der Prototyp geht pro Stunde einen Tag vor. Strom abschalten oder laufen lassen?",
      "Прототип за час убегает на сутки вперёд. Отключаем питание или ждём?",
      "Прототип щогодини поспішає на добу. Вимкнути живлення чи залишити як є?",
      "El prototipo adelanta un día cada hora. ¿Cortamos la corriente o lo dejamos en marcha?",
    ),
    choices: [
      line(
        "Cut the power",
        "Abschalten",
        "Отключить",
        "Вимкнути",
        "Cortar la corriente",
      ),
      line(
        "Let it run",
        "Weiterlaufen",
        "Ждать",
        "Залишити як є",
        "Dejarlo en marcha",
      ),
    ],
    branches: [
      line(
        "It keeps ticking. Even the battery on the bench is pulsing. I think we built a receiver.",
        "Sie tickt weiter. Selbst die Batterie auf der Werkbank pulsiert. Wir haben wohl einen Empfänger gebaut.",
        "Тиканье продолжается. Даже батарейка на столе пульсирует. Кажется, мы собрали приёмник.",
        "Він досі цокає. Навіть батарея на столі пульсує. Схоже, ми зібрали приймач.",
        "Sigue haciendo tictac. Hasta la batería de la mesa palpita. Creo que construimos un receptor.",
      ),
      line(
        "The hands just stopped on the day we land on Mars. There’s a second shadow on the dial. Hold this lens.",
        "Die Zeiger stehen am Tag der Marslandung. Ein zweiter Schatten fällt aufs Zifferblatt. Halt mal die Linse.",
        "Стрелки остановились в день посадки на Марс. На циферблате вторая тень. Подержи линзу.",
        "Стрілки зупинилися на даті посадки на Марс. На циферблаті друга тінь. Потримай лінзу.",
        "Las agujas se han parado el día que llegamos a Marte. Hay otra sombra en la esfera. Sujeta esta lente.",
      ),
    ],
    end: line(
      "Those clicks are coordinates. Pack a screwdriver. Looks like we have a repair appointment on another planet.",
      "Das Klicken sind Koordinaten. Pack einen Schraubenzieher ein. Wir haben einen Reparaturtermin auf einem anderen Planeten.",
      "Щелчки передают координаты. Бери отвёртку. Нас ждут на ремонт на другой планете.",
      "Ці клацання передають координати. Бери викрутку. Схоже, нас чекає ремонт на іншій планеті.",
      "Esos clics son coordenadas. Coge un destornillador. Parece que tenemos una reparación en otro planeta.",
    ),
  },
];
export type Story = (typeof cast)[number];
export function rank(popular: boolean, items = cast) {
  const max = (i: number) => Math.max(1, ...items.map((c) => c.stats[i]!));
  const score = (c: Story) => {
    const share = (i: number) => Math.log1p(c.stats[i]!) / Math.log1p(max(i));
    const lifetime = 0.6 * share(0) + 0.4 * share(1);
    const trend = (0.6 * c.stats[2]!) / max(2) + (0.4 * c.stats[3]!) / max(3);
    return popular
      ? 0.85 * lifetime + 0.15 * trend
      : 0.35 * lifetime + 0.65 * trend;
  };
  return [...items].sort((a, b) => score(b) - score(a));
}
