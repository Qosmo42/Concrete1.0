// 植物简介的英文对照表（186 条）。
// 为什么不直接往 plants.js 里加字段：那份数据被「植物简介一致性」QA 逐条比对，
// 混进 186 个英文字段会让检查变难读；翻译单独成表，改文案时两边对着改。
// 键必须与 plants.js 的 desc 原文逐字一致（含全角标点），否则查不到就走原文。
export const PLANT_DESC = {
  '红玫瑰热烈如火，是爱情的头号代表': 'Red roses burn bright — the classic emblem of love.',
  '母爱的象征，花瓣层叠芬芳，献给母亲的花': 'Layered, fragrant petals — the flower of motherly love, given to mothers.',
  '蓝紫花瓣层层展开，花心翘起一弯橙黄，像落在叶间的一小片晴空':
    'Blue-violet petals opening layer by layer, an orange-yellow curl at the heart like a scrap of clear sky between leaves.',
  '三片心形小叶挤成一簇，偶尔多出一片，就成了被幸运偏爱的四叶草':
    'Three heart-shaped leaves crowd into a clump; now and then a fourth appears — the clover that luck favours.',
  '花姿雅致清香宜人，象征百年好合': 'Elegant in form, gently scented, a symbol of two lives joined for good.',
  '杯状花冠在春光里举起，像一排彩色小酒杯':
    'Cup-shaped blooms raised into the spring light, like a row of tiny coloured glasses.',
  '山茶冬末春初开花，花瓣温润如玉':
    'Camellias open as winter ends; the petals feel as smooth as polished jade.',
  '紫蓝色花穗香气舒缓，普罗旺斯的代表':
    'Violet-blue spikes with a soothing scent — the signature of Provence.',
  '细茎托着白、黄、珊瑚色的小花，风一吹就轻轻点头':
    'Thin stems hold small white, yellow and coral flowers that nod at the slightest breeze.',
  '伞形花球团在枝头，粉紫花瓣层层叠叠，窗台上一开就是小半年':
    'Umbrella-shaped clusters of layered pink-violet petals; on a windowsill they bloom for nearly half a year.',
  '佛焰苞洁白如马蹄，优雅高贵，象征忠贞':
    'A spathe white as a horse hoof — elegant, dignified, a sign of constancy.',
  '花形似蝶翩然欲飞，被誉为兰中皇后':
    'Flowers shaped like butterflies about to lift off; called the queen of orchids.',
  '钟形花朵似风铃，微风中轻轻摇曳':
    'Bell-shaped blooms like wind chimes, swaying in the lightest air.',
  '纯白玫瑰象征纯洁与天真，是最真挚的爱意':
    'Pure white roses stand for innocence and candour — love at its most earnest.',
  '蝶形蓝紫花如鸢鸟展翅，彩虹女神的化身':
    'Butterfly-shaped blue-violet flowers like a kite taking wing — the rainbow goddess in flower form.',
  '兔耳状花朵喜迎宾客，花语是优美与纯情':
    'Rabbit-ear blooms that seem to welcome guests; their language is grace and pure affection.',
  '钟状小白花如山谷风铃，象征幸福归来':
    'Small bell-like white flowers ringing in a valley; they mean happiness coming home.',
  '花瓣似跳舞的女孩，又名跳舞兰，活泼灵动':
    'Petals like a girl mid-dance — also called the dancing orchid, light and lively.',
  '蓝紫色花穗密密匝匝，香气浓得化不开':
    'Densely packed violet-blue spikes with a scent too thick to walk away from.',
  '月季月月开花，粉瓣层叠，代表感动与爱的宣言':
    'Blooming month after month in layered pink — a standing declaration of feeling.',
  '粉瓣黄蕊，晨开暮合，像一盏盏照水的小灯':
    'Pink petals, yellow heart; open at dawn, closed at dusk, like little lamps lighting the water.',
  '绒球一吹四散，随风播种自由飞翔':
    'One breath scatters the fluff; it sows itself on the wind and flies free.',
  '芳香草本，香气沁人心脾，提神醒脑':
    'A fragrant herb whose scent clears the head and lifts the mood.',
  '白色小花簇拥枝头，清香如梅，春意盈盈':
    'Clusters of small white flowers, fresh as plum blossom — spring on every branch.',
  '抹茶奶油配一层薄薄的糖霜，清苦里回甘':
    'Matcha cream under a thin veil of sugar: a bitter edge that turns sweet.',
  '花瓣外白内黄，像切开的水煮蛋，热带香气清甜':
    'White outside, yellow inside, like a halved boiled egg, with a sweet tropical scent.',
  '朝开暮落的朱槿花，温柔地开满整树':
    'Hibiscus that opens at dawn and falls at dusk, filling the whole tree gently.',
  '三月樱花如云，风一过就落一场浅粉的雨':
    'In March the blossoms hang like cloud; one gust and down comes a pale pink rain.',
  '紫花瀑布垂挂，暮春时节如梦如幻':
    'Cascades of purple flowers in late spring — closer to a dream than a plant.',
  '君子之节，宁折不弯，四季青翠挺拔':
    'The gentleman among plants: it would break before it bent, green and upright all year.',
  '春日橡树抽出粉嫩新叶，沉稳里透出一点俏':
    'A spring oak pushing soft pink leaves — steady, with a touch of mischief.',
  '早春柳色如烟，朦胧嫩绿，诗意盎然':
    'Early-spring willow haze, a tender green that reads like a line of poetry.',
  '心形叶片满满，象征永恒的爱与约定':
    'Full of heart-shaped leaves — a promise of love that lasts.',
  '蓝紫色钟形花缀满枝头，花语是回忆与真挚':
    'Violet bell-shaped flowers crowd the branches; their language is memory and sincerity.',
  '早春先花后叶，粉白一片，沾衣欲湿杏花雨':
    'Flowering before its leaves in early spring, a wash of pink-white — apricot-blossom rain that almost dampens your sleeve.',
  '沙漠绿球浑身尖刺，耐旱生命力顽强':
    'A green desert globe covered in spines, stubbornly good at staying alive.',
  '红伞白点的蘑菇，像森林里的小小红灯笼':
    'A red cap speckled white — a tiny lantern left in the woods.',
  '沙漠巨人柱高耸挺拔，耐旱生命的象征':
    'The tall column of the desert, standing straight — life that thrives on almost nothing.',
  '圆滚滚的西瓜躺在叶间，切开就是夏天的清甜':
    'Round watermelons resting among the leaves; slice one open and summer pours out.',
  '花盘追着太阳转，是光明与希望的象征':
    'Its face follows the sun — light and hope, in flower form.',
  '世界最大的花，猩红花冠霸气，气味浓烈':
    'The largest flower in the world: a scarlet crown and an unforgettable smell.',
  '出淤泥而不染，夏日水中君子':
    'Rising clean out of the mud — the gentleman of the summer water.',
  '罂粟科娇艳红花，相传是虞姬碧血所化':
    'A vivid red poppy, said to have grown from the blood of Lady Yu.',
  '杏粉色重瓣层层包裹，像一场慢慢展开的告白':
    'Apricot-pink petals folded again and again, like a confession opening slowly.',
  '月下美人，夜间短暂绽放，刹那即永恒':
    'The beauty under the moon: one brief night of bloom, a moment that stays.',
  '粉紫色花穗挺立，像一串停在茎上的小金鱼':
    'Upright pink-violet spikes, like little goldfish perched on a stem.',
  '花型繁复花瓣层叠，雍容华贵':
    'Intricate blooms of layered petals — generous and stately.',
  '橙蓝相间的花冠像振翅的极乐鸟，热烈又自由':
    'Orange and blue like a bird of paradise mid-flight: ardent and free.',
  '粉白花朵密密簇拥，开起来热热闹闹':
    'Pink-white flowers packed tight — spring at its noisiest.',
  '食肉植物，叶片如捕兽夹，专诱捕小虫':
    'A plant that eats: leaves like traps, built to catch small insects.',
  '花如烈焰燃烧，热情奔放': 'Petals like flame — all heat and no restraint.',
  '紫色花球高擎如星，是夏日花境里的点睛之笔':
    'A purple globe held high like a star — the accent of a summer border.',
  '可可碎铺满奶油，浓郁里带一点脆':
    'Cocoa crumbs over cream: rich, with a little crunch.',
  '柠檬奶油清爽酸甜，像午后的一束阳光':
    'Lemon cream, bright and tart — an afternoon of sunlight in a cup.',
  '红辣椒挂满枝头，热烈又泼辣的小灌木':
    'Red chillies all over the branches — a small shrub with a hot temper.',
  '羽状大叶在风里翻涌，树荫下挂一张吊床，就是海滨的夏天':
    'Feathery fronds rolling in the wind; hang a hammock in the shade and it is a seaside summer.',
  '大叶舒展，成串香蕉垂挂，热带水果代表':
    'Broad leaves unfurled, bunches hanging heavy — the tropics in one plant.',
  '夏日橡树枝繁叶茂，撑起一片浓荫':
    'A summer oak in full leaf, holding up a whole roof of shade.',
  '花开如烟花绽放，绚烂夺目':
    'Flowers bursting like fireworks, impossible to look away from.',
  '凤梨屋顶长满绿叶，热带小屋里住着夏天':
    'A pineapple roof sprouting leaves — summer lives in this little tropical house.',
  '西瓜皮搭成的小屋，红瓤门前藏着夏日清凉':
    'A hut built from watermelon rind, with cool summer hiding behind a red door.',
  '万圣节南瓜灯，橙黄圆滚滚，鬼节氛围满满':
    'A Halloween jack-o-lantern: orange, round, and full of mischief.',
  '金秋稻浪翻滚，稻米飘香丰收时节':
    'Golden autumn rice rolling in waves, the smell of harvest in the air.',
  '橙黄花盘迎着太阳，热烈又明朗':
    'Orange-yellow faces turned to the sun — warm and open.',
  '秋冬开花花期绵长，寓意健康长寿':
    'Blooming long through autumn and winter; it stands for health and long life.',
  '秋霜下傲然开放，花中隐逸君子':
    'Opening proudly under autumn frost — the hermit among flowers.',
  '芦花白穗在风里摇，秋水边站成一片诗意':
    'White reed plumes swaying by autumn water, standing there like a line of poetry.',
  '橙香奶油夹心，明亮酸甜的秋日小点':
    'Orange cream inside: a bright, tart autumn bite.',
  '青提奶油夹心，清甜脆爽的绿色小点':
    'Green grape cream inside: crisp, clean and sweet.',
  '咖啡奶油夹心，微苦回甘，像专注后的清醒':
    'Coffee cream inside: bitter then sweet, like the clarity after deep focus.',
  '蓝莓奶油夹心，酸甜里藏着森林的蓝':
    'Blueberry cream inside, with the blue of the forest folded into the tartness.',
  '蓝莓奶油顶着小花，酸甜清爽的一杯':
    'Blueberry cream under a small flower — one cool, tangy cup.',
  '叶面洒满银白斑点，像被星光轻轻点过':
    'Leaves scattered with silver-white dots, as if starlight had brushed them.',
  '稻草人站在田间，守护丰收':
    'A scarecrow in the field, keeping watch over the harvest.',
  '扇形叶金黄落一地，是植物活化石':
    'Fan-shaped leaves turning gold and falling — a living fossil of a tree.',
  '秋日红叶似火，层林尽染':
    'Autumn leaves like fire, the whole wood dyed through.',
  '果实烤后味如面包，热带食粮树':
    'Its fruit tastes of bread once roasted — the pantry tree of the tropics.',
  '枝头红苹果累累，平安之果':
    'Branches heavy with red apples — the fruit of peace.',
  '夜色里结出弯弯的月亮，枝头悬着一整片安静':
    'It bears a crescent moon at night; a whole quiet hangs from its branches.',
  '秋日橡树叶片转金，橡果落满林间':
    'An autumn oak turning gold, acorns scattered through the wood.',
  '树干里长出小房子，是精灵的居所':
    'A little house grown inside the trunk — where the sprites live.',
  '中秋前后桂香飘十里，金粟飘香':
    'Around mid-autumn the osmanthus carries ten miles — tiny gold grains of scent.',
  '春日满树黄花如风铃，入秋叶色转黄':
    'A spring tree hung with yellow bells; by autumn the leaves turn gold too.',
  '白桦树皮洁白，秋日叶色金黄斑驳':
    'White bark, and autumn leaves in mottled gold.',
  '羽毛状叶片入秋转成锈红，水畔挺拔如塔，落叶铺满涟漪':
    'Feathery leaves turning rust-red in autumn; it stands like a tower by the water, fallen needles drifting across the ripples.',
  '低矮密实的枝叶，是花园里最安静的底色':
    'Low, dense growth — the quietest ground tone in any garden.',
  '野火烧不尽，春风吹又生':
    'Fire cannot finish it; the spring wind brings it back.',
  '毛茸茸的花穗翘成猫尾，风一吹就轻轻摇':
    'Fuzzy spikes curled up like cat tails, swaying at the first breeze.',
  '肥厚叶片饱满多汁，萌系盆栽代表':
    'Thick, juicy leaves — the poster child of cute succulents.',
  '凌波仙子亭亭玉立，新春清供佳品':
    'The fairy above the water, standing tall — a New Year offering.',
  '叶片开裂如龟背，热带观叶植物':
    'Leaves split like a turtle shell — a tropical foliage favourite.',
  '常青枝叶编成花环，挂上门楣就是圣诞':
    'Evergreen woven into a wreath; hang it over the door and it is Christmas.',
  '白雪般的小花垂首开放，是冬末第一声春讯':
    'Snow-white bells nodding open — winter last word and spring first.',
  '冰棱凝结成花，晶莹剔透': 'Icicles grown into flowers, clear as glass.',
  '常绿针叶灌木，结出蓝紫色小浆果':
    'An evergreen conifer shrub bearing small blue-violet berries.',
  '草莓奶油夹心，粉嫩得像一小口春天':
    'Strawberry cream inside — a pink bite of spring.',
  '草莓奶油顶着小花，甜点杯里装着一整天的好心情':
    'Strawberry cream under a little flower: a whole good day in one cup.',
  '银白色叶片如霜似雪，自带清冷光泽':
    'Silver-white foliage, frost in leaf form, with a cool sheen of its own.',
  '心形绿叶垂蔓生长，耐阴好养的室内绿植':
    'Heart-shaped leaves trailing down — an easy houseplant that tolerates shade.',
  '针叶层层平展，雪压枝头也不改苍翠':
    'Needles laid out in tiers; even under snow it keeps its deep green.',
  '枝头点点白花，像一场停在树上的春天':
    'White blossoms dotting the branches — a spring that stopped on a tree.',
  '木板与枝叶搭起的小屋，藏着童年的秘密基地':
    'A hut of planks and leaves: the secret base of childhood.',
  '树洞里藏着小鸟窝，生机盎然':
    'A small nest tucked in a hollow — life, quietly going on.',
  '青黄果实挂满枝头，风里都是清冽的酸香':
    'Green and yellow fruit all over; the wind itself turns tart.',
  '三株并肩长成，共用一片树荫和一份热闹':
    'Three trunks grown shoulder to shoulder, sharing one patch of shade and one happy noise.',
  '枝干如章鱼触手伸展，奇幻造型':
    'Branches reaching out like octopus arms — a shape out of a storybook.',
  '树冠长成猫脸形状，可爱萌趣':
    'A crown that grew into a cat face: pure charm.',
  '黄山迎客松姿态，伸臂迎八方来客':
    'The stance of the Huangshan welcoming pine, one arm out for every guest.',
  '冬日常青树，装点彩灯礼物':
    'An evergreen for winter, dressed in lights and gifts.',
  '冬日里仍披着一树蓝叶，橡果挂在枝间，苍劲又安静':
    'Still wearing blue leaves in winter, acorns between the branches — old, strong and quiet.',
  '树冠长成小狗模样，活泼可爱': 'A crown shaped like a puppy — lively and lovable.',
  '暮色里枝叶泛着微光，安静地守着园子':
    'Its leaves glow faintly at dusk, quietly keeping the garden.',
  '寒冬里先花后叶，暗香浮动，愈冷愈精神':
    'Flowering before its leaves in deep winter; the colder it gets, the better it looks.',
  '硕果金黄大吉大利，年宵佳果':
    'Golden fruit, good fortune — the fruit of the New Year.',
  '枝梢覆着一层雪白，像刚落过一场小雪':
    'Tips dusted white, as if a light snow had just passed.',
  '翅膀造型的树，是守护天使的化身':
    'A tree with wings — a guardian angel, rooted.',
  '叶片分叉如鹿角，附生枝头，冬日里也苍翠':
    'Fronds forking like antlers, growing on the branch — green even in winter.',
  '树皮剥落处露出青黄粉紫，像被雨洗过的彩虹':
    'Where the bark peels, green, yellow, pink and violet show through — a rainbow after rain.',
  '冬日枝头红柿高悬，事事如意':
    'Red persimmons hanging through winter — everything as you wish it.',
  '枝头缀着星形果，木质沉实如铁，四季常青地守着海风':
    'Star-shaped fruit on the branches; wood heavy as iron, evergreen against the sea wind.',
  '木棉树姿挺拔，红絮如焰，为冬日添一分热烈':
    'A tall kapok with red silk like flame, adding heat to winter.',
  '蓝花簇成一颗小小地球，绿叶像大陆边缘，提醒人照看星球':
    'Blue flowers gathered into a small Earth, green leaves for coastlines — a reminder to look after the planet.',
  '七片花瓣七种颜色，传说集齐四季的人才会遇见':
    'Seven petals, seven colours; legend says only those who have gathered all four seasons meet one.',
  '蓝色珊瑚枝上缀着黄色星点，像海底亮起一片星空':
    'Yellow stars on blue coral branches — a night sky lit under the sea.',
  '草莓巧克力蛋糕，双重甜蜜':
    'Strawberry and chocolate in one cake — sweetness twice over.',
  '樱桃和蓝莓堆在芝士上，酸甜和浓郁叠成一小块':
    'Cherries and blueberries over cheesecake: tart and rich stacked into one small slice.',
  '咖啡与可可粉叠进奶油，苦香里藏着午后的清醒':
    'Coffee and cocoa folded into cream — an afternoon clarity inside the bitterness.',
  '抹茶绿蛋糕造型，日式清新': 'A matcha-green cake, clean and Japanese.',
  '柠檬黄蛋糕造型，酸甜清新': 'A lemon-yellow cake: tart, bright, light.',
  '巧克力蛋糕夹着酒渍樱桃，可可香里透出一点微醺':
    'Chocolate cake with brandied cherries — a little tipsy under the cocoa.',
  '蓝莓蛋糕造型，蓝紫色甜蜜': 'A blueberry cake in blue-violet sweetness.',
  '鲜草莓蛋糕造型，少女心满满':
    'A fresh strawberry chiffon — girlish to the last crumb.',
  '树冠长出一支螺旋尖角，像独角兽停在林间':
    'A spiral horn grown from the crown — a unicorn paused in the wood.',
  '提灯般的花瓣，夜里会亮起暖光':
    'Petals like lanterns that light up warm after dark.',
  '枝头挂满月饼，中秋团圆甜蜜':
    'Mooncakes hanging from every branch — reunion, and something sweet.',
  '夜间自发光，荧光点点如星海':
    'It glows at night, flecks of light like a sea of stars.',
  '丛枝招财运，富贵满盈': 'Clustered branches that beckon fortune — wealth, overflowing.',
  '彼岸花，花开无叶叶生无花，相思相望不相见':
    'The flower of the far shore: bloom without leaf, leaf without bloom — longing that never meets.',
  '一节一节向上，风过时沙沙作响，清瘦有节':
    'Rising joint by joint, rustling when the wind passes — slender, and with integrity.',
  '枝头挂满糖果甜品，甜蜜梦想成真':
    'Candy and sweets on every branch — a sweet dream come true.',
  '枝头挂满小星星，夜空许愿之树':
    'Hung with little stars — the wishing tree of the night sky.',
  '树干内嵌时钟，是时间的守护者':
    'A clock set into the trunk — the keeper of time.',
  '半透明的菇伞泛着幽光，像森林里的小幽灵':
    'A translucent cap with a faint glow — a small ghost of the forest.',
  '紫色树冠沉稳厚重，像森林深处的一顶华盖':
    'A purple crown, heavy and steady — a canopy deep in the wood.',
  '累计专注满五个月，数字蜡烛和樱桃小花一起把这份坚持点亮':
    'Five months of focus banked; numbered candles and cherry blossoms light up the streak.',
  '枝干托起一颗半开的橙色星球，像把一小片宇宙种在花园里':
    'Branches holding up a half-open orange planet — a small universe planted in the garden.',
  '云雾缭绕的老树，传说树下许的愿都会发芽':
    'An old tree wrapped in mist; wishes made beneath it are said to sprout.',
  '树中有灵生机勃勃，孕育生命':
    'A spirit in the tree, brimming with life.',
  '累计专注满六个月，奶油、甜甜圈和黄花堆成一场小小的庆祝':
    'Six months of focus; cream, doughnuts and yellow flowers piled into a small celebration.',
  '蓝色心形树叶，宁静之心': 'Blue heart-shaped leaves — a calm heart.',
  '树上挂满各式甜品，甜食爱好者的天堂':
    'Every kind of dessert on the branches — a paradise for the sweet-toothed.',
  '魔法蘑菇散发幽光，巫师的好伙伴':
    'A magic mushroom with an eerie glow — a witch good company.',
  '一团会发光的绿色星体，叶片里藏着森林的微光':
    'A glowing green orb; the faint light of the forest is tucked inside its leaves.',
  '累计专注满七个月，水汽和花香绕着粉色蛋糕塔，甜意一层层淌下来':
    'Seven months of focus; mist and blossom circling a pink cake tower, sweetness running down in layers.',
  '石像头顶悬着一颗水晶球，安静地看着园子':
    'A crystal ball above a stone figure, watching the garden quietly.',
  '金色羽翼环着一团暖光，像有小小的精灵停在花间':
    'Golden wings around a warm glow — a small spirit resting among the flowers.',
  '七彩渐变树叶，绚丽夺目':
    'Leaves in a seven-colour gradient — impossible to ignore.',
  '累计专注满八个月，两只松鼠守着木纹蛋糕，坚果和奶油堆起坚持的欢喜':
    'Eight months of focus; two squirrels guard a wood-grain cake, nuts and cream heaped into the joy of keeping on.',
  '累计专注满九个月，蛋糕上的蜡烛替这段坚持点亮第一簇期待':
    'Nine months of focus; the candles on the cake light the first spark of what comes next.',
  '累计专注满十个月，紫色小花围满蛋糕，两个小仙子守着这份甜':
    'Ten months of focus; small purple flowers ring the cake and two little sprites keep watch over the sweetness.',
  '中秋月圆之夜，树上挂着一轮圆月':
    'On the full moon of mid-autumn, a whole moon hangs from this tree.',
  '鬼怪造型树，万圣节鬼气森森':
    'A tree built like a ghost — Halloween all the way down.',
  '吉祥树招财进宝，办公室标配':
    'The lucky money tree — standard issue for any office.',
  '森林核心之心，绿意盎然孕育万物':
    'The heart of the forest: green through and through, giving rise to everything.',
  '累计专注满十一个月，马卡龙一层层垒上蛋糕架，暖意越堆越高':
    'Eleven months of focus; macarons stacked tier by tier, warmth piling higher.',
  '满树红花如焰，像一只落在枝头的凤凰':
    'A tree of red flame — a phoenix come down to rest.',
  '可可色的棉花糖挂满枝头，软乎乎地甜':
    'Cocoa-coloured marshmallows on every branch, soft and sweet.',
  '金色光芒笼罩，神圣光明': 'Wrapped in golden light — sacred, bright.',
  '深紫近黑的树冠，夜里像一团安静的影子':
    'A crown so deep a purple it reads black — a quiet shadow after dark.',
  '叶尖垂着水珠般的果实，一颗颗亮得像珍珠':
    'Fruit like water drops at the leaf tips, each one bright as a pearl.',
  '枝头悬一颗小小的世界': 'A small world hanging from the branches.',
  '累计专注满十二个月，纸杯蛋糕堆成小山，给十二个月的坚持收个甜尾巴':
    'Twelve months of focus; cupcakes piled into a hill — a sweet ending to a year of keeping on.',
  '可可色的雪落满枝头，甜得像是冬天开的玩笑':
    'Cocoa-coloured snow over every branch — a joke winter played, and a sweet one.',
  '齿轮与木马组成的国度，每一片叶子都能上发条':
    'A country of gears and wooden horses where every leaf can be wound up.',
  '糖霜屋顶、姜饼围墙，空气里都是肉桂的暖香':
    'Icing roofs, gingerbread walls, and warm cinnamon in the air.',
  '肉桂与丁香挂在枝头，煮一壶热红酒的冬天':
    'Cinnamon and cloves on the branches — a winter made for mulled wine.',
  '枝梢结满霜花，每一朵都替人记着一个愿望':
    'Frost flowers on every tip, each one holding somebody wish.',
  '铁线莲攀上木架，蓝紫花心像舞台中央的一束光':
    'Clematis climbing the trellis; the blue-violet heart is a spotlight at centre stage.',
  '酸模叶脉清亮，酸涩里带着草地清晨的气息':
    'Sorrel with bright veins — tartness with a morning-meadow smell.',
  '落叶松针叶柔软，秋天会换上一身温柔的黄':
    'Soft larch needles that turn a gentle yellow in autumn.',
  '毛茛花瓣薄得透光，亮黄像一小块阳光':
    'Buttercup petals thin enough to let light through — a small piece of sunshine.',
  '绣线菊成簇盛开，细碎白花像落了一身星屑':
    'Spiraea in clusters; tiny white flowers like stardust caught on the branches.',
  '腊梅在寒里开花，香气清冷又固执':
    'Wintersweet blooming in the cold, its scent cool and stubborn.',
  '虎皮花斑纹鲜明，像把野性穿在了花瓣上':
    'Tiger flowers with bold stripes — the wild worn on the petals.',
  '蓝花楹化作的小精灵，抖一抖翅膀就落一场紫雨':
    'A sprite of the jacaranda: one shake of its wings and purple rain falls.',
  '天竺葵香气里醒来的精灵，裙摆是层层的粉':
    'A sprite woken by geranium scent, skirt after skirt of pink.',
};
