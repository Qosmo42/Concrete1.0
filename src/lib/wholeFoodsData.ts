import type { WholeFoodEntry } from "./wholeFoods";

/** Per-100g values from USDA FoodData Central / Matvaretabellen (rounded). Format: id|name|aliases|kcal|protein|carbs|fat|defaultGrams */
const RAW = `pork-tenderloin-raw|Raw Pork Tenderloin|pork tenderloin,svinefilet,svinemørbrad,pork fillet|109|21|0|2.2|150
pork-tenderloin-cooked|Cooked Pork Tenderloin|roasted pork tenderloin,stekt svinefilet|143|26|0|3.5|150
pork-loin-lean-raw|Raw Pork Loin (lean)|pork loin,pork chop lean,svinekotelett mager,ytrefilet svin|121|21.5|0|3.8|150
pork-loin-lean-cooked|Cooked Pork Loin (lean)|pork chop cooked lean,stekt svinekotelett|172|29|0|5.6|150
pork-chop-raw|Raw Pork Chop (regular)|pork chops,svinekotelett,koteletter|197|19.5|0|13|180
pork-chop-cooked|Cooked Pork Chop (regular)|fried pork chop,grilled pork chop,stekt kotelett|231|25.5|0|14|180
pork-shoulder-raw|Raw Pork Shoulder / Butt|pork butt,boston butt,svinebog,pork shoulder|186|17.5|0|12.5|150
pork-shoulder-cooked|Cooked Pork Shoulder|roast pork shoulder,braised pork shoulder,stekt svinebog|269|23|0|19|150
pork-leg-raw|Raw Pork Leg / Fresh Ham|pork leg,fresh ham,svinelår,svinestek,skinkestek rå|136|20.5|0|5.9|150
pork-leg-cooked|Cooked Pork Leg / Roast Ham|roast pork leg,pork leg roast,svinestek stekt,skinkestek|211|28.5|0|10.5|150
pork-knuckle-raw|Raw Pork Knuckle / Hock|svineknoke,pork hock,pork knuckle,ham hock,pork legs|220|18|0|16.5|200
pork-knuckle-cooked|Cooked Pork Knuckle / Hock|svineknoke kokt,boiled pork hock,roasted pork knuckle,pork legs cooked|260|22|0|19|200
pork-belly-raw|Raw Pork Belly|pork belly,svineside,sideflesk,ribbe rå|518|9.3|0|53|150
pork-belly-roasted|Roasted Pork Belly / Ribbe|ribbe,roast pork belly,julribbe,crackling pork|420|16|0|39|150
pork-ground-lean-raw|Raw Ground Pork (lean)|lean ground pork,svinekjøttdeig mager,pork mince lean|155|19|0|8.5|150
pork-ground-raw|Raw Ground Pork (regular)|ground pork,svinekjøttdeig,pork mince,minced pork|263|17|0|21|150
pork-ground-cooked|Cooked Ground Pork|fried ground pork,stekt svinekjøttdeig,cooked pork mince|297|25.7|0|20.8|150
pork-ribs-raw|Raw Pork Spare Ribs|spare ribs,pork ribs,svineribbe,ribs|277|15.5|0|23.4|250
pork-ribs-cooked|Cooked Pork Spare Ribs|bbq ribs,baked spare ribs,grilled pork ribs|385|28|0|30|250
bacon-raw|Raw Bacon|bacon,bacon rå,baconskiver|417|13|0.7|40|50
bacon-crispy|Crispy Fried Bacon|cooked bacon,stekt bacon,crispy bacon|541|37|1.4|42|30
spekeskinke|Cured Ham / Spekeskinke|spekeskinke,prosciutto,serrano ham,parma ham,cured ham|250|28|0.5|15|30
kokt-skinke|Cooked Ham / Kokt Skinke|kokt skinke,sliced ham,deli ham,ham,skinke pålegg|110|19|1.5|3|30
pork-sausage|Pork Sausage|pølse,pork sausage,middagspølse|300|12.5|2.5|27|100
grillpolse|Grill Sausage / Grillpølse|grillpølse,bbq sausage,hot dog sausage|245|11|4|20|80
wienerpolse|Wiener Sausage / Wienerpølse|wienerpølse,wiener,frankfurter,hot dog|230|11|3.5|19|80
pulled-pork|Pulled Pork|pulled pork,revet svinekjøtt,smoked pork shoulder|210|24|3|11|150
pork-neck-raw|Raw Pork Neck|svinenakke,pork neck,pork collar,nakkekoteletter|200|17.5|0|14.5|150
pork-neck-cooked|Cooked Pork Neck|grilled pork neck,stekt svinenakke|265|24|0|18.5|150
chorizo|Chorizo|chorizo,spansk pølse|455|24|2|38|50
salami|Salami|salami,pepperoni,salamiskiver|407|22.5|1.5|34|30
beef-sirloin-raw|Raw Beef Sirloin|sirloin,beef sirloin,mørbrad,top sirloin,ytrefilet storfe|142|21.5|0|6|200
beef-sirloin-cooked|Cooked Beef Sirloin|grilled sirloin,sirloin steak,stekt mørbrad|206|29.5|0|9|200
ribeye-raw|Raw Ribeye / Entrecote|ribeye,entrecote,rib eye steak|250|19|0|19.5|250
ribeye-cooked|Cooked Ribeye / Entrecote|grilled ribeye,stekt entrecote,ribeye steak cooked|291|24|0|21.5|250
beef-tenderloin-raw|Raw Beef Tenderloin|indrefilet,beef tenderloin,filet mignon,oksefilet|158|21|0|8|200
beef-tenderloin-cooked|Cooked Beef Tenderloin|stekt indrefilet,cooked filet mignon|218|29|0|11|200
beef-chuck-raw|Raw Beef Chuck / Stew Beef|chuck,stew beef,høyrygg,gryterett kjøtt,beef chuck,grytekjøtt|180|19|0|11.5|200
beef-chuck-cooked|Cooked Beef Chuck / Stew Beef|braised beef,beef stew meat cooked,kokt høyrygg|255|30|0|15|200
beef-brisket-raw|Raw Beef Brisket|brisket,bryst storfe|208|18.5|0|15|200
beef-brisket-cooked|Cooked Beef Brisket|smoked brisket,braised brisket|290|28|0|19.5|200
flank-steak-raw|Raw Flank Steak|flank steak,flanke,bavette|155|21|0|7.5|200
flank-steak-cooked|Cooked Flank Steak|grilled flank steak|192|27.5|0|8.5|200
beef-ground-5-raw|Raw Ground Beef 5%|5% beef,kjøttdeig 5%,lean beef mince,ground beef 5,extra lean ground beef|128|20.5|0|5|150
beef-ground-5-cooked|Cooked Ground Beef 5%|stekt karbonadedeig,5% beef cooked|164|26|0|6.4|150
beef-ground-10-raw|Raw Ground Beef 10%|10% beef,kjøttdeig 10%,ground beef 10,beef mince 10|176|20|0|10|150
beef-ground-10-cooked|Cooked Ground Beef 10%|10% beef cooked,stekt kjøttdeig 10%|217|26|0|12.5|150
beef-ground-14-raw|Raw Ground Beef 14%|14% beef,kjøttdeig,kjøttdeig 14%,ground beef,beef mince,minced beef|205|18.5|0|14.5|150
beef-ground-14-cooked|Cooked Ground Beef 14%|stekt kjøttdeig,14% beef cooked,cooked mince|250|25|0|16.5|150
beef-ground-20-raw|Raw Ground Beef 20%|20% beef,ground beef 20,80/20 beef,kjøttdeig 20%|254|17|0|20|150
beef-ground-20-cooked|Cooked Ground Beef 20%|20% beef cooked,80/20 beef cooked|272|25.5|0|18.5|150
roast-beef|Roast Beef (sliced)|roastbiff,roast beef,deli roast beef|135|23|1|4.5|50
beef-jerky|Beef Jerky|jerky,beef jerky,tørket kjøtt|410|33|11|25.6|30
corned-beef|Corned Beef|corned beef,sprengt oksebryst|251|18|0.5|19|60
veal-cutlet-raw|Raw Veal Cutlet|kalv,kalvekjøtt,veal,kalveschnitzel,veal escalope|112|20.5|0|3|150
veal-cutlet-cooked|Cooked Veal Cutlet|stekt kalv,cooked veal|170|31|0|4.5|150
lamb-chop-raw|Raw Lamb Chop|lammekotelett,lamb chops,lamb loin|250|17.5|0|20|150
lamb-chop-cooked|Cooked Lamb Chop|grilled lamb chop,stekt lammekotelett|295|25|0|21|150
lamb-leg-raw|Raw Lamb Leg|lammelår,lamb leg,leg of lamb,lammestek|162|20.5|0|8.8|200
lamb-leg-cooked|Cooked Lamb Leg|roast lamb leg,stekt lammelår|230|28.5|0|12.5|200
lamb-shoulder-raw|Raw Lamb Shoulder|fårikålkjøtt,lamb shoulder,lammebog,fenalår rå|230|17|0|18|200
lamb-shoulder-cooked|Cooked Lamb Shoulder / Fårikål meat|fårikål,kokt lammebog,braised lamb shoulder|270|23|0|19.5|200
lamb-ground-raw|Raw Ground Lamb|ground lamb,lammekjøttdeig,lamb mince|282|16.5|0|23.4|150
lamb-ground-cooked|Cooked Ground Lamb|cooked lamb mince,stekt lammekjøttdeig|283|24.8|0|19.6|150
moose-raw|Raw Moose|elg,elgkjøtt,moose,elgstek|102|22|0|0.8|200
moose-cooked|Cooked Moose|stekt elg,moose steak|134|29|0|1|200
venison-raw|Raw Venison / Deer|hjort,hjortekjøtt,venison,deer,rådyr|120|23|0|2.4|200
venison-cooked|Cooked Venison|stekt hjort,venison steak|158|30|0|3.2|200
reindeer-raw|Raw Reindeer|reinsdyr,reinsdyrkjøtt,reindeer,finnbiff|121|22.5|0|3.3|150
reindeer-cooked|Cooked Reindeer / Finnbiff|finnbiff,stekt reinsdyr|160|29|0|4.5|150
chicken-thigh-skin-raw|Raw Chicken Thigh (skin-on)|chicken thigh skin,kyllinglår med skinn|221|16.5|0|16.6|150
chicken-thigh-skin-cooked|Cooked Chicken Thigh (skin-on)|roasted chicken thigh skin,grilled kyllinglår|229|24|0|15|150
chicken-thigh-cooked|Cooked Chicken Thigh (boneless)|cooked chicken thigh,stekt kyllinglår,boneless thigh cooked,kyllinglårfilet stekt|179|24.8|0|8.2|150
chicken-drumstick-raw|Raw Chicken Drumstick|drumstick,kyllingklubbe,chicken legs|161|19|0|9.2|150
chicken-drumstick-cooked|Cooked Chicken Drumstick|roasted drumstick,grillet kyllingklubbe|195|24|0|10.2|150
chicken-wings-raw|Raw Chicken Wings|chicken wings,kyllingvinger|203|17.5|0|14.5|150
chicken-wings-cooked|Cooked Chicken Wings|baked wings,grilled chicken wings,buffalo wings plain|266|27|0|17|150
chicken-ground-raw|Raw Ground Chicken|ground chicken,kyllingkjøttdeig,chicken mince|143|17.4|0|8.1|150
chicken-ground-cooked|Cooked Ground Chicken|stekt kyllingkjøttdeig,cooked chicken mince|189|23.3|0|10.9|150
rotisserie-chicken|Rotisserie Chicken|grillkylling,rotisserie chicken,roast chicken|190|26|0|9.5|200
turkey-breast-raw|Raw Turkey Breast|kalkunfilet,turkey breast,kalkunbryst|114|23.7|0|1.5|150
turkey-breast-cooked|Cooked Turkey Breast|stekt kalkunfilet,roast turkey breast,turkey slices|147|30|0|2|150
turkey-ground-raw|Raw Ground Turkey|ground turkey,kalkunkjøttdeig,turkey mince|148|19.7|0|7.7|150
turkey-ground-cooked|Cooked Ground Turkey|stekt kalkunkjøttdeig,cooked turkey mince|203|27.4|0|10.4|150
duck-breast-raw|Raw Duck Breast (skin-on)|andebryst,duck breast,and|201|19|0|13.5|180
duck-breast-cooked|Cooked Duck Breast|stekt andebryst,roast duck breast|236|25|0|15|180
salmon-baked|Baked Salmon|cooked salmon,stekt laks,ovnsbakt laks,grilled salmon|206|22|0|12.4|150
smoked-salmon|Smoked Salmon / Røkelaks|røkelaks,smoked salmon,gravlaks|117|18.3|0|4.3|60
cod-cooked|Cooked Cod|kokt torsk,baked cod,stekt torsk,cooked cod|105|23|0|0.9|180
pollock-raw|Raw Pollock / Sei|sei,seifilet,pollock,coley,saithe|82|18.5|0|0.9|180
pollock-cooked|Cooked Pollock / Sei|stekt sei,cooked pollock|111|23.5|0|1.2|180
haddock-raw|Raw Haddock / Hyse|hyse,haddock|74|16.3|0|0.5|180
haddock-cooked|Cooked Haddock|kokt hyse,baked haddock|90|20|0|0.6|180
mackerel-raw|Raw Mackerel|makrell,mackerel,fresh mackerel|205|18.6|0|13.9|150
mackerel-cooked|Cooked Mackerel|stekt makrell,grilled mackerel,smoked mackerel,røkt makrell|262|23.9|0|17.8|150
mackerel-tomato|Mackerel in Tomato Sauce|makrell i tomat,stabburet makrell,mackerel tomato|190|13|4|13.5|85
trout-raw|Raw Trout / Ørret|ørret,trout,regnbueørret,rainbow trout|141|20|0|6.6|150
trout-cooked|Cooked Trout|stekt ørret,baked trout|168|24|0|7.4|150
tuna-water|Tuna in Water|tunfisk i vann,canned tuna,tuna water,tunfisk|116|26|0|1|120
tuna-oil|Tuna in Oil|tunfisk i olje,tuna in oil|198|29|0|8.2|120
herring-pickled|Pickled Herring / Sild|sild,marinert sild,pickled herring,herring|262|14|9.5|18|60
herring-raw|Raw Herring|fersk sild,herring fillet|158|18|0|9|150
shrimp-cooked|Cooked Shrimp / Prawns|reker,shrimp,prawns,kokte reker|99|24|0.2|0.3|100
mussels-cooked|Cooked Mussels / Blåskjell|blåskjell,mussels|172|24|7.4|4.5|100
crab-cooked|Cooked Crab / Krabbe|krabbe,crab,crab meat,krabbeskjell|97|19.4|0|1.5|100
sardines|Sardines in Oil|sardiner,sardines|208|24.6|0|11.5|90
fish-cakes|Fish Cakes / Fiskekaker|fiskekaker,fish cakes,fiskeboller|165|9|11|9|100
fish-pudding|Fish Pudding / Fiskepudding|fiskepudding,fish pudding|125|7|9|7|120
calamari|Calamari / Squid|squid,blekksprut,calamari|92|15.6|3.1|1.4|100
egg-boiled|Boiled Egg|kokt egg,hard boiled egg,boiled eggs|155|12.6|1.1|10.6|60
egg-fried|Fried Egg|stekt egg,fried eggs,speilegg|196|13.6|0.8|15|60
egg-yolk|Egg Yolk|eggeplomme,egg yolks|322|15.9|3.6|26.5|17
cottage-cheese-regular|Cottage Cheese (regular)|cottage cheese 4%,hytteost|98|11.1|3.4|4.3|200
cottage-cheese-lean|Cottage Cheese (mager)|mager cottage cheese,cottage cheese light,cottage cheese 1,5%|72|13|2.5|1.5|200
kesam-regular|Kesam / Kvarg (regular)|kesam,kvarg,quark,kesam 7%|97|7|4|6|150
kesam-lean|Kesam / Kvarg (mager)|kesam mager,mager kvarg,lean quark,kvarg 1%|58|11|3.3|0.2|150
kvarg-vanilla|Kvarg Vanilje|vanilje kvarg,kesam vanilje,vanilla quark|73|10|6|0.4|150
skyr-flavored|Skyr (flavored)|skyr vanilje,skyr jordbær,flavoured skyr,skyr blåbær|78|8.5|9.5|0.2|160
greek-yogurt-0|Greek Yogurt 0%|greek yogurt 0,gresk yoghurt 0%,fat free greek yogurt|59|10.2|3.6|0.4|170
greek-yogurt-2|Greek Yogurt 2%|greek yogurt 2,gresk yoghurt 2%|73|10|3.9|2|170
greek-yogurt-10|Greek Yogurt 10%|greek yogurt full fat,gresk yoghurt 10%,tyrkisk yoghurt|133|5.5|4|10.5|150
natural-yogurt|Natural Yogurt|yoghurt naturell,plain yogurt,naturell yoghurt|64|3.5|5|3.2|150
kefir|Biola / Kefir|biola,kefir,kulturmelk|46|3.4|4.5|1.5|250
milk-skim|Skim Milk / Skummetmelk|skummet melk,skummetmelk,skim milk,fat free milk|35|3.5|4.5|0.1|250
milk-extra-light|Ekstra Lett Melk 0.5%|ekstra lett melk,0.5% milk|39|3.5|4.5|0.5|250
milk-light|Lett Melk 1%|lettmelk,lett melk,1% milk,low fat milk|42|3.4|4.5|1|250
milk-whole|Whole Milk / Helmelk|helmelk,whole milk,full fat milk,h-melk|64|3.4|4.6|3.5|250
butter|Butter / Smør|smør,butter|717|0.9|0.1|81|10
bremykt|Bremykt / Margarine|bremykt,margarin,margarine,soft spread|540|0|0.5|60|10
heavy-cream|Heavy Cream / Kremfløte|kremfløte,heavy cream,whipping cream,double cream|340|2.1|2.9|36|30
matflote|Cooking Cream / Matfløte|matfløte,cooking cream,light cream|200|2.6|3.5|20|50
sour-cream-light|Light Sour Cream / Lettrømme|lettrømme,light sour cream,rømme 18%|185|3|3.6|18|30
sour-cream-full|Sour Cream / Seterrømme|seterrømme,rømme,sour cream,rømme 35%|338|2.2|2.8|35|30
norvegia|Gulost / Norvegia|gulost,norvegia,yellow cheese,hvitost,gouda|351|27|0|27|30
jarlsberg|Jarlsberg|jarlsberg,swiss cheese,emmental|362|27|0|28|30
mozzarella|Mozzarella|mozzarella,fresh mozzarella|280|22|2.2|20|60
parmesan|Parmesan|parmesan,parmigiano|431|38|4.1|29|15
feta|Feta|feta,fetaost,salatost|264|14.2|4.1|21.3|40
brunost|Brunost / Gudbrandsdalsost|brunost,gudbrandsdalsost,brown cheese,geitost|466|9.5|43|28|20
cream-cheese|Cream Cheese / Kremost|kremost,cream cheese,philadelphia,snøfrisk|342|6|4|34|30
cheddar|Cheddar|cheddar,cheddar cheese|403|25|1.3|33|30
halloumi|Halloumi|halloumi,grilling cheese|321|21|2|25|80
casein|Casein Protein Powder|casein,kasein,casein powder|360|78|8|1.5|30
soy-milk|Soy Milk|soyamelk,soy milk|43|3.3|2.5|1.8|250
oat-milk|Oat Milk|havremelk,oat milk,oatly|46|1|6.7|1.5|250
almond-milk|Almond Milk (unsweetened)|mandelmelk,almond milk|15|0.5|0.3|1.2|250
white-rice-raw|White Rice (raw)|white rice dry,ris rå,uncooked rice,rice raw,hvit ris|360|6.7|79|0.6|80
white-rice-cooked|White Rice (cooked)|cooked rice,kokt ris,white rice,rice|130|2.7|28|0.3|200
brown-rice-raw|Brown Rice (raw)|brown rice dry,fullkornsris rå,naturris|367|7.5|76|2.7|80
brown-rice-cooked|Brown Rice (cooked)|cooked brown rice,kokt fullkornsris,brown rice|123|2.7|25.6|1|200
basmati-raw|Basmati Rice (raw)|basmati dry,basmatiris rå|355|8|78|0.6|80
basmati-cooked|Basmati Rice (cooked)|basmati,basmatiris,cooked basmati|121|3.5|25.2|0.4|200
jasmine-raw|Jasmine Rice (raw)|jasmine rice dry,jasminris rå|356|7|79|0.5|80
jasmine-cooked|Jasmine Rice (cooked)|jasmine rice,jasminris,cooked jasmine|129|2.7|28|0.3|200
oatmeal-cooked|Oatmeal / Havregrøt (cooked with water)|havregrøt,oatmeal,porridge,grøt|71|2.5|12|1.5|300
pasta-dry|Pasta (dry)|pasta raw,spaghetti dry,penne dry,makaroni,uncooked pasta|371|13|75|1.5|90
pasta-cooked|Pasta (cooked)|pasta,spaghetti,penne,cooked pasta,kokt pasta|158|5.8|31|0.9|200
pasta-ww-dry|Wholewheat Pasta (dry)|fullkornspasta,whole wheat pasta dry|348|14.6|67|2.5|90
pasta-ww-cooked|Wholewheat Pasta (cooked)|cooked fullkornspasta,whole wheat pasta|149|6|30|1.7|200
potato-raw|Potato (raw)|potet,poteter,raw potato|77|2|17|0.1|200
potato-boiled|Boiled Potatoes|kokte poteter,boiled potato,potatoes|87|1.9|20|0.1|200
potato-baked|Baked Potato|bakt potet,ovnsbakt potet,baked potatoes|93|2.5|21|0.1|200
potato-mashed|Mashed Potatoes / Potetmos|potetmos,mashed potato,mash|106|2|15.5|4.2|200
fries|French Fries / Pommes Frites|pommes frites,fries,chips,french fries|312|3.4|41|15|150
sweet-potato-raw|Sweet Potato (raw)|søtpotet,sweet potato,raw sweet potato|86|1.6|20|0.1|200
sweet-potato-baked|Sweet Potato (baked)|bakt søtpotet,baked sweet potato|90|2|20.7|0.2|200
sourdough|Sourdough Bread|surdeigsbrød,sourdough|274|10|52|2.5|50
wholegrain-bread|Wholegrain Bread / Grovbrød|grovbrød,wholegrain bread,brown bread,kneippbrød,whole wheat bread|240|9.5|40|3.5|40
white-bread|White Bread / Loff|loff,white bread,toast,fint brød|266|8.5|50|3.3|35
rye-bread|Rye Bread / Rugbrød|rugbrød,rye bread,pumpernickel|259|8.5|48|3.3|40
crispbread|Crispbread / Knekkebrød|knekkebrød,crispbread,wasa,ryvita|366|10|63|3.5|12
tortilla-wheat|Tortilla Wrap (wheat)|tortilla,wrap,lefse,tortilla wrap|310|8.5|51|7.5|60
tortilla-ww|Tortilla Wrap (wholegrain)|fullkorn tortilla,wholegrain wrap,whole wheat tortilla|290|9|46|7|60
pita|Pita Bread|pita,pitabrød|275|9|55.7|1.2|60
bagel|Bagel|bagel,plain bagel|257|10|50|1.6|90
couscous-dry|Couscous (dry)|couscous dry,couscous rå|376|12.8|77|0.6|70
couscous-cooked|Couscous (cooked)|couscous,cooked couscous|112|3.8|23|0.2|180
quinoa-dry|Quinoa (dry)|quinoa dry,quinoa rå|368|14|64|6|70
quinoa-cooked|Quinoa (cooked)|quinoa,cooked quinoa|120|4.4|21.3|1.9|180
buckwheat-dry|Buckwheat (dry)|bokhvete,buckwheat,bokhvete rå|343|13.3|71.5|3.4|70
buckwheat-cooked|Buckwheat (cooked)|kokt bokhvete,cooked buckwheat,kasha|92|3.4|20|0.6|180
bulgur-dry|Bulgur (dry)|bulgur,bulgur rå|342|12.3|76|1.3|70
bulgur-cooked|Bulgur (cooked)|cooked bulgur,kokt bulgur|83|3.1|18.6|0.2|180
rice-cakes|Rice Cakes / Riskaker|riskaker,rice cakes,riskake|387|8|81.5|2.8|10
pancakes|Pancakes / Pannekaker|pannekaker,pancakes,pannekake|227|6.4|28|9.7|80
waffles|Waffles / Vafler|vafler,waffles,vaffel|291|7.9|33|14|70
cornflakes|Cornflakes|cornflakes,corn flakes,frokostblanding|378|7|84|0.9|40
granola|Granola / Müsli|granola,müsli,muesli,musli|440|10|64|15|50
broccoli|Broccoli|brokkoli,broccoli|34|2.8|7|0.4|100
cauliflower|Cauliflower|blomkål,cauliflower|25|1.9|5|0.3|100
spinach|Spinach|spinat,spinach|23|2.9|3.6|0.4|50
kale|Kale|grønnkål,kale|49|4.3|8.8|0.9|50
lettuce|Lettuce|salat,isbergsalat,lettuce,romaine,iceberg|15|1.4|2.9|0.2|50
tomato|Tomato|tomat,tomater,tomato|18|0.9|3.9|0.2|120
cherry-tomato|Cherry Tomatoes|cherrytomater,cherry tomato,snacktomater|20|1|3.9|0.2|100
cucumber|Cucumber|agurk,cucumber|15|0.7|3.6|0.1|100
onion|Onion (red / yellow)|løk,rødløk,onion,red onion,yellow onion|40|1.1|9.3|0.1|80
garlic|Garlic|hvitløk,garlic|149|6.4|33|0.5|5
bell-pepper|Bell Pepper|paprika,bell pepper,red pepper,peppers|31|1|6|0.3|120
zucchini|Zucchini / Squash|squash,zucchini,courgette|17|1.2|3.1|0.3|150
eggplant|Eggplant / Aubergine|aubergine,eggplant|25|1|6|0.2|150
mushrooms|Mushrooms|sjampinjong,sopp,mushrooms,champignon|22|3.1|3.3|0.3|100
carrots|Carrots|gulrot,gulrøtter,carrots|41|0.9|9.6|0.2|100
peas|Green Peas|erter,grønne erter,peas|81|5.4|14.5|0.4|80
green-beans|Green Beans|aspargesbønner,green beans,haricots verts|31|1.8|7|0.2|100
sweet-corn|Sweet Corn|mais,sweet corn,corn|86|3.3|19|1.4|80
cabbage|Cabbage / Kål|kål,hvitkål,cabbage|25|1.3|5.8|0.1|100
asparagus|Asparagus|asparges,asparagus|20|2.2|3.9|0.1|100
celery|Celery|selleri,stangselleri,celery|16|0.7|3|0.2|50
avocado|Avocado|avokado,avocado|160|2|8.5|14.7|80
wok-mix|Frozen Wok Mix|wokgrønnsaker,wok mix,stir fry vegetables,frossen grønnsaksblanding|35|2|6|0.3|150
banana|Banana|banan,banana|89|1.1|22.8|0.3|120
apple|Apple|eple,apple|52|0.3|13.8|0.2|150
pear|Pear|pære,pear|57|0.4|15|0.1|160
orange|Orange|appelsin,orange|47|0.9|11.8|0.1|150
clementine|Clementine / Mandarin|klementin,mandarin,clementine|47|0.9|12|0.2|75
strawberries|Strawberries|jordbær,strawberries|32|0.7|7.7|0.3|150
blueberries|Blueberries|blåbær,blueberries|57|0.7|14.5|0.3|100
raspberries|Raspberries|bringebær,raspberries|52|1.2|12|0.7|100
grapes|Grapes|druer,grapes|69|0.7|18|0.2|100
watermelon|Watermelon|vannmelon,watermelon|30|0.6|7.6|0.2|250
pineapple|Pineapple|ananas,pineapple|50|0.5|13|0.1|150
mango|Mango|mango|60|0.8|15|0.4|150
kiwi|Kiwi|kiwi|61|1.1|14.7|0.5|75
peach|Peach|fersken,peach,nektarin|39|0.9|9.5|0.3|150
dates|Dates|dadler,dates,medjool|282|2.5|75|0.4|30
raisins|Raisins|rosiner,raisins|299|3.1|79|0.5|30
lentils-red-dry|Red Lentils (dry)|røde linser,red lentils dry,linser|358|24|60|2.2|70
lentils-cooked|Lentils (cooked)|cooked lentils,kokte linser,green lentils cooked,red lentils cooked|116|9|20|0.4|150
lentils-green-dry|Green Lentils (dry)|grønne linser,green lentils dry|352|24.6|63|1.1|70
chickpeas-dry|Chickpeas (dry)|kikerter tørre,chickpeas dry|378|20.5|63|6|70
chickpeas-cooked|Chickpeas (cooked / canned)|kikerter,chickpeas,garbanzo|139|7.2|22.5|2.4|150
black-beans|Black Beans (cooked)|svarte bønner,black beans|132|8.9|23.7|0.5|150
kidney-beans|Kidney Beans (cooked)|kidneybønner,kidney beans,red beans|127|8.7|22.8|0.5|150
edamame|Edamame|edamame,soybeans,soyabønner|121|11.9|8.9|5.2|100
tofu|Tofu (firm)|tofu,firm tofu|144|15.8|2.8|8.7|150
hummus|Hummus|hummus,houmous|166|7.9|14.3|9.6|50
almonds|Almonds|mandler,almonds|579|21|21.6|49.9|30
walnuts|Walnuts|valnøtter,walnuts|654|15.2|13.7|65.2|30
cashews|Cashews|cashewnøtter,cashews|553|18.2|30|43.9|30
peanuts|Peanuts|peanøtter,peanuts|567|25.8|16|49.2|30
hazelnuts|Hazelnuts|hasselnøtter,hazelnuts|628|15|16.7|60.8|30
pistachios|Pistachios|pistasj,pistachios|560|20.2|27.2|45.3|30
pecans|Pecans|pekannøtter,pecans|691|9.2|13.9|72|30
peanut-butter|Peanut Butter|peanøttsmør,peanut butter|588|25|20|50|20
almond-butter|Almond Butter|mandelsmør,almond butter|614|21|19|55.5|20
tahini|Tahini|tahini,sesampasta|595|17|21|54|15
chia|Chia Seeds|chiafrø,chia seeds,chia|486|16.5|42|30.7|15
flax|Flax Seeds|linfrø,flax seeds,flaxseed|534|18.3|28.9|42.2|15
pumpkin-seeds|Pumpkin Seeds|gresskarkjerner,pumpkin seeds|559|30.2|10.7|49|20
sunflower-seeds|Sunflower Seeds|solsikkekjerner,sunflower seeds|584|20.8|20|51.5|20
rapeseed-oil|Rapeseed / Canola Oil|rapsolje,canola oil,rapeseed oil,vegetable oil|884|0|0|100|10
coconut-oil|Coconut Oil|kokosolje,coconut oil|892|0|0|99|10
mayonnaise|Mayonnaise|majones,mayonnaise,mayo|680|1|0.6|75|15
light-mayo|Light Mayo|lettmajones,light mayo,light mayonnaise|260|1|8|25|15
ketchup|Ketchup|ketchup,tomatketchup|101|1.2|25|0.1|15
mustard|Mustard|sennep,mustard|66|4.4|5.8|4|10
soy-sauce|Soy Sauce|soyasaus,soy sauce|53|8.1|4.9|0.6|15
teriyaki|Teriyaki Sauce|teriyaki,teriyakisaus|89|5.9|15.6|0|15
bbq-sauce|BBQ Sauce|bbq saus,barbecue sauce,bbq sauce|172|0.8|41|0.6|20
sweet-chili|Sweet Chili Sauce|sweet chili,sweet chilisaus|200|0.4|49|0.3|15
sriracha|Sriracha|sriracha,chili sauce|93|1.9|19|0.9|10
pesto|Pesto|pesto,basil pesto|420|5|6|42|20
passata|Tomato Passata / Sauce|passata,tomatsaus,tomato sauce,hakkede tomater,crushed tomatoes|29|1.4|5|0.2|100
honey|Honey|honning,honey|304|0.3|82|0|15
maple-syrup|Maple Syrup|lønnesirup,maple syrup|260|0|67|0.1|20
jam|Jam|syltetøy,jam,jordbærsyltetøy|250|0.4|60|0.1|20
sugar|Sugar|sukker,sugar|387|0|100|0|10
dark-chocolate-70|Dark Chocolate 70%|mørk sjokolade 70,dark chocolate 70,kokesjokolade|598|7.8|46|42.6|20
dark-chocolate-85|Dark Chocolate 85%|mørk sjokolade 85,dark chocolate 85|600|11|20|52|20
milk-chocolate|Milk Chocolate|melkesjokolade,milk chocolate,kvikk lunsj,freia|535|7.7|59|29.7|30`;

export const EXTRA_WHOLE_FOODS: WholeFoodEntry[] = RAW.trim().split("\n").map((line) => {
  const [id, name, aliases, kcal, p, c, f, g] = line.split("|");
  return {
    id,
    name,
    aliases: aliases.split(",").map((a) => a.trim()).filter(Boolean),
    kcalPer100g: Number(kcal),
    proteinPer100g: Number(p),
    carbsPer100g: Number(c),
    fatPer100g: Number(f),
    defaultGrams: Number(g),
  };
});
