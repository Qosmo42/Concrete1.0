export type WorldRegion =
  | "Asia"
  | "Europe"
  | "North America"
  | "South America"
  | "Africa"
  | "Oceania";

export interface WorldCountry {
  code: string;
  name: string;
  region: WorldRegion;
  capital: string;
  places: string[];
}

export const WORLD_REGIONS: ("All" | WorldRegion)[] = [
  "All",
  "Asia",
  "Europe",
  "North America",
  "South America",
  "Africa",
  "Oceania",
];

/** Complete directory of 195 recognized sovereign countries with key places to visit */
export const WORLD_COUNTRIES: WorldCountry[] = [
  // ASIA (48)
  { code: "AF", name: "Afghanistan", region: "Asia", capital: "Kabul", places: ["Kabul", "Bamyan Valley", "Herat"] },
  { code: "AM", name: "Armenia", region: "Asia", capital: "Yerevan", places: ["Yerevan", "Lake Sevan", "Dilijan"] },
  { code: "AZ", name: "Azerbaijan", region: "Asia", capital: "Baku", places: ["Baku", "Sheki", "Gabala"] },
  { code: "BH", name: "Bahrain", region: "Asia", capital: "Manama", places: ["Manama", "Muharraq", "Riffa"] },
  { code: "BD", name: "Bangladesh", region: "Asia", capital: "Dhaka", places: ["Dhaka", "Cox's Bazar", "Sundarbans"] },
  { code: "BT", name: "Bhutan", region: "Asia", capital: "Thimphu", places: ["Thimphu", "Paro Valley", "Punakha"] },
  { code: "BN", name: "Brunei", region: "Asia", capital: "Bandar Seri Begawan", places: ["Bandar Seri Begawan", "Ulu Temburong"] },
  { code: "KH", name: "Cambodia", region: "Asia", capital: "Phnom Penh", places: ["Siem Reap", "Angkor Wat", "Phnom Penh"] },
  { code: "CN", name: "China", region: "Asia", capital: "Beijing", places: ["Beijing", "Shanghai", "Guilin", "Xi'an"] },
  { code: "CY", name: "Cyprus", region: "Asia", capital: "Nicosia", places: ["Paphos", "Limassol", "Nicosia"] },
  { code: "GE", name: "Georgia", region: "Asia", capital: "Tbilisi", places: ["Tbilisi", "Batumi", "Kazbegi"] },
  { code: "IN", name: "India", region: "Asia", capital: "New Delhi", places: ["Goa", "Jaipur", "Kerala", "Agra", "Mumbai", "Udaipur"] },
  { code: "ID", name: "Indonesia", region: "Asia", capital: "Jakarta", places: ["Bali", "Ubud", "Yogyakarta", "Jakarta"] },
  { code: "IR", name: "Iran", region: "Asia", capital: "Tehran", places: ["Isfahan", "Shiraz", "Tehran"] },
  { code: "IQ", name: "Iraq", region: "Asia", capital: "Baghdad", places: ["Baghdad", "Erbil", "Babylon"] },
  { code: "IL", name: "Israel", region: "Asia", capital: "Jerusalem", places: ["Jerusalem", "Tel Aviv", "Dead Sea"] },
  { code: "JP", name: "Japan", region: "Asia", capital: "Tokyo", places: ["Tokyo", "Kyoto", "Osaka", "Hokkaido"] },
  { code: "JO", name: "Jordan", region: "Asia", capital: "Amman", places: ["Petra", "Wadi Rum", "Amman"] },
  { code: "KZ", name: "Kazakhstan", region: "Asia", capital: "Astana", places: ["Almaty", "Astana", "Charyn Canyon"] },
  { code: "KW", name: "Kuwait", region: "Asia", capital: "Kuwait City", places: ["Kuwait City", "Failaka Island"] },
  { code: "KG", name: "Kyrgyzstan", region: "Asia", capital: "Bishkek", places: ["Bishkek", "Issyk-Kul", "Karakol"] },
  { code: "LA", name: "Laos", region: "Asia", capital: "Vientiane", places: ["Luang Prabang", "Vang Vieng", "Vientiane"] },
  { code: "LB", name: "Lebanon", region: "Asia", capital: "Beirut", places: ["Beirut", "Byblos", "Baalbek"] },
  { code: "MY", name: "Malaysia", region: "Asia", capital: "Kuala Lumpur", places: ["Kuala Lumpur", "Penang", "Langkawi"] },
  { code: "MV", name: "Maldives", region: "Asia", capital: "Malé", places: ["Malé", "Baa Atoll", "Maafushi"] },
  { code: "MN", name: "Mongolia", region: "Asia", capital: "Ulaanbaatar", places: ["Ulaanbaatar", "Gobi Desert", "Terelj"] },
  { code: "MM", name: "Myanmar", region: "Asia", capital: "Naypyidaw", places: ["Bagan", "Inle Lake", "Yangon"] },
  { code: "NP", name: "Nepal", region: "Asia", capital: "Kathmandu", places: ["Kathmandu", "Pokhara", "Everest Region"] },
  { code: "KP", name: "North Korea", region: "Asia", capital: "Pyongyang", places: ["Pyongyang", "Mount Myohyang"] },
  { code: "OM", name: "Oman", region: "Asia", capital: "Muscat", places: ["Muscat", "Wahiba Sands", "Salalah"] },
  { code: "PK", name: "Pakistan", region: "Asia", capital: "Islamabad", places: ["Hunza Valley", "Lahore", "Islamabad"] },
  { code: "PS", name: "Palestine", region: "Asia", capital: "Ramallah", places: ["Bethlehem", "Ramallah", "Jericho"] },
  { code: "PH", name: "Philippines", region: "Asia", capital: "Manila", places: ["Palawan", "Boracay", "Cebu", "Manila"] },
  { code: "QA", name: "Qatar", region: "Asia", capital: "Doha", places: ["Doha", "Souq Waqif", "Khor Al Adaid"] },
  { code: "SA", name: "Saudi Arabia", region: "Asia", capital: "Riyadh", places: ["AlUla", "Riyadh", "Jeddah"] },
  { code: "SG", name: "Singapore", region: "Asia", capital: "Singapore", places: ["Marina Bay", "Sentosa", "Orchard Road"] },
  { code: "KR", name: "South Korea", region: "Asia", capital: "Seoul", places: ["Seoul", "Busan", "Jeju Island"] },
  { code: "LK", name: "Sri Lanka", region: "Asia", capital: "Sri Jayawardenepura Kotte", places: ["Colombo", "Kandy", "Galle", "Ella"] },
  { code: "SY", name: "Syria", region: "Asia", capital: "Damascus", places: ["Damascus", "Aleppo", "Palmyra"] },
  { code: "TJ", name: "Tajikistan", region: "Asia", capital: "Dushanbe", places: ["Dushanbe", "Pamir Highway", "Iskanderkul"] },
  { code: "TH", name: "Thailand", region: "Asia", capital: "Bangkok", places: ["Bangkok", "Chiang Mai", "Phuket", "Krabi", "Thonburi"] },
  { code: "TL", name: "Timor-Leste", region: "Asia", capital: "Dili", places: ["Dili", "Atauro Island", "Baucau"] },
  { code: "TR", name: "Turkey", region: "Asia", capital: "Ankara", places: ["Istanbul", "Cappadocia", "Antalya"] },
  { code: "TM", name: "Turkmenistan", region: "Asia", capital: "Ashgabat", places: ["Ashgabat", "Darvaza"] },
  { code: "AE", name: "United Arab Emirates", region: "Asia", capital: "Abu Dhabi", places: ["Dubai", "Abu Dhabi", "Ras Al Khaimah"] },
  { code: "UZ", name: "Uzbekistan", region: "Asia", capital: "Tashkent", places: ["Samarkand", "Bukhara", "Tashkent"] },
  { code: "VN", name: "Vietnam", region: "Asia", capital: "Hanoi", places: ["Hanoi", "Ha Long Bay", "Hoi An", "Ho Chi Minh City"] },
  { code: "YE", name: "Yemen", region: "Asia", capital: "Sanaa", places: ["Sanaa", "Socotra Island"] },

  // EUROPE (44)
  { code: "AL", name: "Albania", region: "Europe", capital: "Tirana", places: ["Tirana", "Berat", "Saranda"] },
  { code: "AD", name: "Andorra", region: "Europe", capital: "Andorra la Vella", places: ["Andorra la Vella", "Soldeu"] },
  { code: "AT", name: "Austria", region: "Europe", capital: "Vienna", places: ["Vienna", "Salzburg", "Hallstatt"] },
  { code: "BY", name: "Belarus", region: "Europe", capital: "Minsk", places: ["Minsk", "Brest", "Mir Castle"] },
  { code: "BE", name: "Belgium", region: "Europe", capital: "Brussels", places: ["Brussels", "Bruges", "Ghent"] },
  { code: "BA", name: "Bosnia and Herzegovina", region: "Europe", capital: "Sarajevo", places: ["Sarajevo", "Mostar"] },
  { code: "BG", name: "Bulgaria", region: "Europe", capital: "Sofia", places: ["Sofia", "Plovdiv", "Varna"] },
  { code: "HR", name: "Croatia", region: "Europe", capital: "Zagreb", places: ["Dubrovnik", "Split", "Plitvice Lakes"] },
  { code: "CZ", name: "Czechia", region: "Europe", capital: "Prague", places: ["Prague", "Cesky Krumlov", "Brno"] },
  { code: "DK", name: "Denmark", region: "Europe", capital: "Copenhagen", places: ["Copenhagen", "Aarhus", "Odense"] },
  { code: "EE", name: "Estonia", region: "Europe", capital: "Tallinn", places: ["Tallinn", "Tartu", "Pärnu"] },
  { code: "FI", name: "Finland", region: "Europe", capital: "Helsinki", places: ["Helsinki", "Lapland", "Turku"] },
  { code: "FR", name: "France", region: "Europe", capital: "Paris", places: ["Paris", "Nice", "Lyon", "Provence"] },
  { code: "DE", name: "Germany", region: "Europe", capital: "Berlin", places: ["Berlin", "Munich", "Hamburg", "Bavaria"] },
  { code: "GR", name: "Greece", region: "Europe", capital: "Athens", places: ["Santorini", "Athens", "Mykonos", "Crete"] },
  { code: "HU", name: "Hungary", region: "Europe", capital: "Budapest", places: ["Budapest", "Lake Balaton", "Eger"] },
  { code: "IS", name: "Iceland", region: "Europe", capital: "Reykjavik", places: ["Reykjavik", "Golden Circle", "Vik"] },
  { code: "IE", name: "Ireland", region: "Europe", capital: "Dublin", places: ["Dublin", "Galway", "Cliffs of Moher"] },
  { code: "IT", name: "Italy", region: "Europe", capital: "Rome", places: ["Rome", "Venice", "Amalfi Coast", "Florence"] },
  { code: "LV", name: "Latvia", region: "Europe", capital: "Riga", places: ["Riga", "Jurmala", "Sigulda"] },
  { code: "LI", name: "Liechtenstein", region: "Europe", capital: "Vaduz", places: ["Vaduz", "Malbun"] },
  { code: "LT", name: "Lithuania", region: "Europe", capital: "Vilnius", places: ["Vilnius", "Kaunas", "Trakai"] },
  { code: "LU", name: "Luxembourg", region: "Europe", capital: "Luxembourg", places: ["Luxembourg City", "Vianden"] },
  { code: "MT", name: "Malta", region: "Europe", capital: "Valletta", places: ["Valletta", "Mdina", "Gozo"] },
  { code: "MD", name: "Moldova", region: "Europe", capital: "Chișinău", places: ["Chișinău", "Orheiul Vechi"] },
  { code: "MC", name: "Monaco", region: "Europe", capital: "Monaco", places: ["Monte Carlo", "Monaco-Ville"] },
  { code: "ME", name: "Montenegro", region: "Europe", capital: "Podgorica", places: ["Kotor", "Budva", "Durmitor"] },
  { code: "NL", name: "Netherlands", region: "Europe", capital: "Amsterdam", places: ["Amsterdam", "Rotterdam", "Utrecht"] },
  { code: "MK", name: "North Macedonia", region: "Europe", capital: "Skopje", places: ["Ohrid", "Skopje"] },
  { code: "NO", name: "Norway", region: "Europe", capital: "Oslo", places: ["Oslo", "Bergen", "Lofoten", "Tromsø"] },
  { code: "PL", name: "Poland", region: "Europe", capital: "Warsaw", places: ["Kraków", "Warsaw", "Gdańsk"] },
  { code: "PT", name: "Portugal", region: "Europe", capital: "Lisbon", places: ["Lisbon", "Porto", "Algarve", "Sintra"] },
  { code: "RO", name: "Romania", region: "Europe", capital: "Bucharest", places: ["Bucharest", "Brașov", "Transylvania"] },
  { code: "RU", name: "Russia", region: "Europe", capital: "Moscow", places: ["Moscow", "Saint Petersburg", "Lake Baikal"] },
  { code: "SM", name: "San Marino", region: "Europe", capital: "San Marino", places: ["Mount Titano", "Guaita Tower"] },
  { code: "RS", name: "Serbia", region: "Europe", capital: "Belgrade", places: ["Belgrade", "Novi Sad", "Zlatibor"] },
  { code: "SK", name: "Slovakia", region: "Europe", capital: "Bratislava", places: ["Bratislava", "High Tatras"] },
  { code: "SI", name: "Slovenia", region: "Europe", capital: "Ljubljana", places: ["Lake Bled", "Ljubljana", "Piran"] },
  { code: "ES", name: "Spain", region: "Europe", capital: "Madrid", places: ["Barcelona", "Madrid", "Seville", "Mallorca"] },
  { code: "SE", name: "Sweden", region: "Europe", capital: "Stockholm", places: ["Stockholm", "Gothenburg", "Abisko"] },
  { code: "CH", name: "Switzerland", region: "Europe", capital: "Bern", places: ["Zurich", "Zermatt", "Interlaken", "Lucerne"] },
  { code: "UA", name: "Ukraine", region: "Europe", capital: "Kyiv", places: ["Kyiv", "Lviv", "Odesa"] },
  { code: "GB", name: "United Kingdom", region: "Europe", capital: "London", places: ["London", "Edinburgh", "Bath", "Scottish Highlands"] },
  { code: "VA", name: "Vatican City", region: "Europe", capital: "Vatican City", places: ["St. Peter's Basilica", "Vatican Museums"] },

  // NORTH AMERICA (23)
  { code: "AG", name: "Antigua and Barbuda", region: "North America", capital: "Saint John's", places: ["Saint John's", "English Harbour"] },
  { code: "BS", name: "Bahamas", region: "North America", capital: "Nassau", places: ["Nassau", "Exuma Cays"] },
  { code: "BB", name: "Barbados", region: "North America", capital: "Bridgetown", places: ["Bridgetown", "Bathsheba"] },
  { code: "BZ", name: "Belize", region: "North America", capital: "Belmopan", places: ["Ambergris Caye", "Great Blue Hole"] },
  { code: "CA", name: "Canada", region: "North America", capital: "Ottawa", places: ["Vancouver", "Banff", "Toronto", "Montreal"] },
  { code: "CR", name: "Costa Rica", region: "North America", capital: "San José", places: ["Arenal", "Monteverde", "Manuel Antonio"] },
  { code: "CU", name: "Cuba", region: "North America", capital: "Havana", places: ["Havana", "Viñales", "Trinidad"] },
  { code: "DM", name: "Dominica", region: "North America", capital: "Roseau", places: ["Roseau", "Morne Trois Pitons"] },
  { code: "DO", name: "Dominican Republic", region: "North America", capital: "Santo Domingo", places: ["Punta Cana", "Santo Domingo"] },
  { code: "SV", name: "El Salvador", region: "North America", capital: "San Salvador", places: ["San Salvador", "El Tunco"] },
  { code: "GD", name: "Grenada", region: "North America", capital: "Saint George's", places: ["Grand Anse", "Saint George's"] },
  { code: "GT", name: "Guatemala", region: "North America", capital: "Guatemala City", places: ["Antigua", "Lake Atitlán", "Tikal"] },
  { code: "HT", name: "Haiti", region: "North America", capital: "Port-au-Prince", places: ["Jacmel", "Citadelle Laferrière"] },
  { code: "HN", name: "Honduras", region: "North America", capital: "Tegucigalpa", places: ["Roatán", "Copán Ruins"] },
  { code: "JM", name: "Jamaica", region: "North America", capital: "Kingston", places: ["Montego Bay", "Negril", "Blue Mountains"] },
  { code: "MX", name: "Mexico", region: "North America", capital: "Mexico City", places: ["Mexico City", "Tulum", "Oaxaca", "Cancún"] },
  { code: "NI", name: "Nicaragua", region: "North America", capital: "Managua", places: ["Granada", "Ometepe Island"] },
  { code: "PA", name: "Panama", region: "North America", capital: "Panama City", places: ["Panama City", "San Blas Islands", "Boquete"] },
  { code: "KN", name: "Saint Kitts and Nevis", region: "North America", capital: "Basseterre", places: ["Basseterre", "Brimstone Hill"] },
  { code: "LC", name: "Saint Lucia", region: "North America", capital: "Castries", places: ["Pitons", "Soufrière", "Castries"] },
  { code: "VC", name: "Saint Vincent and the Grenadines", region: "North America", capital: "Kingstown", places: ["Bequia", "Tobago Cays"] },
  { code: "TT", name: "Trinidad and Tobago", region: "North America", capital: "Port of Spain", places: ["Port of Spain", "Tobago Beaches"] },
  { code: "US", name: "United States", region: "North America", capital: "Washington, D.C.", places: ["New York", "San Francisco", "Hawaii", "Grand Canyon"] },

  // SOUTH AMERICA (12)
  { code: "AR", name: "Argentina", region: "South America", capital: "Buenos Aires", places: ["Buenos Aires", "Patagonia", "Mendoza"] },
  { code: "BO", name: "Bolivia", region: "South America", capital: "Sucre", places: ["Salar de Uyuni", "La Paz", "Sucre"] },
  { code: "BR", name: "Brazil", region: "South America", capital: "Brasília", places: ["Rio de Janeiro", "São Paulo", "Iguazu Falls"] },
  { code: "CL", name: "Chile", region: "South America", capital: "Santiago", places: ["Santiago", "Atacama Desert", "Torres del Paine"] },
  { code: "CO", name: "Colombia", region: "South America", capital: "Bogotá", places: ["Cartagena", "Medellín", "Bogotá"] },
  { code: "EC", name: "Ecuador", region: "South America", capital: "Quito", places: ["Galápagos Islands", "Quito", "Cuenca"] },
  { code: "GY", name: "Guyana", region: "South America", capital: "Georgetown", places: ["Kaieteur Falls", "Georgetown"] },
  { code: "PY", name: "Paraguay", region: "South America", capital: "Asunción", places: ["Asunción", "Encarnación"] },
  { code: "PE", name: "Peru", region: "South America", capital: "Lima", places: ["Machu Picchu", "Cusco", "Lima"] },
  { code: "SR", name: "Suriname", region: "South America", capital: "Paramaribo", places: ["Paramaribo", "Brownsberg"] },
  { code: "UY", name: "Uruguay", region: "South America", capital: "Montevideo", places: ["Montevideo", "Punta del Este", "Colonia"] },
  { code: "VE", name: "Venezuela", region: "South America", capital: "Caracas", places: ["Angel Falls", "Los Roques", "Caracas"] },

  // AFRICA (54)
  { code: "DZ", name: "Algeria", region: "Africa", capital: "Algiers", places: ["Algiers", "Constantine", "Tassili n'Ajjer"] },
  { code: "AO", name: "Angola", region: "Africa", capital: "Luanda", places: ["Luanda", "Kalandula Falls"] },
  { code: "BJ", name: "Benin", region: "Africa", capital: "Porto-Novo", places: ["Ganvie", "Ouidah"] },
  { code: "BW", name: "Botswana", region: "Africa", capital: "Gaborone", places: ["Okavango Delta", "Chobe National Park"] },
  { code: "BF", name: "Burkina Faso", region: "Africa", capital: "Ouagadougou", places: ["Ouagadougou", "Bobo-Dioulasso"] },
  { code: "BI", name: "Burundi", region: "Africa", capital: "Gitega", places: ["Lake Tanganyika", "Bujumbura"] },
  { code: "CV", name: "Cabo Verde", region: "Africa", capital: "Praia", places: ["Sal Island", "Santo Antão"] },
  { code: "CM", name: "Cameroon", region: "Africa", capital: "Yaoundé", places: ["Limbe", "Mount Cameroon"] },
  { code: "CF", name: "Central African Republic", region: "Africa", capital: "Bangui", places: ["Bangui", "Dzanga-Sangha"] },
  { code: "TD", name: "Chad", region: "Africa", capital: "N'Djamena", places: ["Zakouma", "Ennedi Plateau"] },
  { code: "KM", name: "Comoros", region: "Africa", capital: "Moroni", places: ["Moroni", "Mohéli"] },
  { code: "CG", name: "Congo", region: "Africa", capital: "Brazzaville", places: ["Brazzaville", "Odzala-Kokoua"] },
  { code: "CD", name: "Democratic Republic of the Congo", region: "Africa", capital: "Kinshasa", places: ["Kinshasa", "Virunga"] },
  { code: "CI", name: "Côte d'Ivoire", region: "Africa", capital: "Yamoussoukro", places: ["Abidjan", "Grand-Bassam"] },
  { code: "DJ", name: "Djibouti", region: "Africa", capital: "Djibouti", places: ["Lake Assal", "Djibouti City"] },
  { code: "EG", name: "Egypt", region: "Africa", capital: "Cairo", places: ["Giza Pyramids", "Luxor", "Cairo", "Sharm El Sheikh"] },
  { code: "GQ", name: "Equatorial Guinea", region: "Africa", capital: "Malabo", places: ["Malabo", "Bioko Island"] },
  { code: "ER", name: "Eritrea", region: "Africa", capital: "Asmara", places: ["Asmara", "Massawa"] },
  { code: "SZ", name: "Eswatini", region: "Africa", capital: "Mbabane", places: ["Mbabane", "Mlilwane Sanctuary"] },
  { code: "ET", name: "Ethiopia", region: "Africa", capital: "Addis Ababa", places: ["Lalibela", "Simien Mountains", "Addis Ababa"] },
  { code: "GA", name: "Gabon", region: "Africa", capital: "Libreville", places: ["Loango National Park", "Libreville"] },
  { code: "GM", name: "Gambia", region: "Africa", capital: "Banjul", places: ["Banjul", "Kololi Beach"] },
  { code: "GH", name: "Ghana", region: "Africa", capital: "Accra", places: ["Accra", "Cape Coast", "Kumasi"] },
  { code: "GN", name: "Guinea", region: "Africa", capital: "Conakry", places: ["Conakry", "Fouta Djallon"] },
  { code: "GW", name: "Guinea-Bissau", region: "Africa", capital: "Bissau", places: ["Bijagós Archipelago", "Bissau"] },
  { code: "KE", name: "Kenya", region: "Africa", capital: "Nairobi", places: ["Maasai Mara", "Nairobi", "Diani Beach"] },
  { code: "LS", name: "Lesotho", region: "Africa", capital: "Maseru", places: ["Sani Pass", "Maletsunyane Falls"] },
  { code: "LR", name: "Liberia", region: "Africa", capital: "Monrovia", places: ["Monrovia", "Robertsport"] },
  { code: "LY", name: "Libya", region: "Africa", capital: "Tripoli", places: ["Leptis Magna", "Tripoli"] },
  { code: "MG", name: "Madagascar", region: "Africa", capital: "Antananarivo", places: ["Avenue of the Baobabs", "Nosy Be"] },
  { code: "MW", name: "Malawi", region: "Africa", capital: "Lilongwe", places: ["Lake Malawi", "Mount Mulanje"] },
  { code: "ML", name: "Mali", region: "Africa", capital: "Bamako", places: ["Bamako", "Djenné"] },
  { code: "MR", name: "Mauritania", region: "Africa", capital: "Nouakchott", places: ["Chinguetti", "Banc d'Arguin"] },
  { code: "MU", name: "Mauritius", region: "Africa", capital: "Port Louis", places: ["Le Morne", "Chamarel", "Grand Baie"] },
  { code: "MA", name: "Morocco", region: "Africa", capital: "Rabat", places: ["Marrakech", "Chefchaouen", "Fes", "Sahara"] },
  { code: "MZ", name: "Mozambique", region: "Africa", capital: "Maputo", places: ["Bazaruto Archipelago", "Maputo"] },
  { code: "NA", name: "Namibia", region: "Africa", capital: "Windhoek", places: ["Sossusvlei", "Etosha", "Swakopmund"] },
  { code: "NE", name: "Niger", region: "Africa", capital: "Niamey", places: ["Niamey", "Agadez"] },
  { code: "NG", name: "Nigeria", region: "Africa", capital: "Abuja", places: ["Lagos", "Abuja", "Calabar"] },
  { code: "RW", name: "Rwanda", region: "Africa", capital: "Kigali", places: ["Kigali", "Volcanoes National Park"] },
  { code: "ST", name: "São Tomé and Príncipe", region: "Africa", capital: "São Tomé", places: ["São Tomé", "Príncipe Island"] },
  { code: "SN", name: "Senegal", region: "Africa", capital: "Dakar", places: ["Dakar", "Gorée Island", "Saint-Louis"] },
  { code: "SC", name: "Seychelles", region: "Africa", capital: "Victoria", places: ["La Digue", "Praslin", "Mahé"] },
  { code: "SL", name: "Sierra Leone", region: "Africa", capital: "Freetown", places: ["Freetown", "Banana Islands"] },
  { code: "SO", name: "Somalia", region: "Africa", capital: "Mogadishu", places: ["Mogadishu", "Laas Geel"] },
  { code: "ZA", name: "South Africa", region: "Africa", capital: "Pretoria", places: ["Cape Town", "Kruger Park", "Garden Route"] },
  { code: "SS", name: "South Sudan", region: "Africa", capital: "Juba", places: ["Juba", "Boma National Park"] },
  { code: "SD", name: "Sudan", region: "Africa", capital: "Khartoum", places: ["Meroë Pyramids", "Khartoum"] },
  { code: "TZ", name: "Tanzania", region: "Africa", capital: "Dodoma", places: ["Zanzibar", "Serengeti", "Mount Kilimanjaro"] },
  { code: "TG", name: "Togo", region: "Africa", capital: "Lomé", places: ["Lomé", "Kpalimé"] },
  { code: "TN", name: "Tunisia", region: "Africa", capital: "Tunis", places: ["Sidi Bou Said", "Carthage", "Djerba"] },
  { code: "UG", name: "Uganda", region: "Africa", capital: "Kampala", places: ["Bwindi Forest", "Kampala", "Murchison Falls"] },
  { code: "ZM", name: "Zambia", region: "Africa", capital: "Lusaka", places: ["Victoria Falls", "South Luangwa"] },
  { code: "ZW", name: "Zimbabwe", region: "Africa", capital: "Harare", places: ["Victoria Falls", "Hwange", "Great Zimbabwe"] },

  // OCEANIA (14)
  { code: "AU", name: "Australia", region: "Oceania", capital: "Canberra", places: ["Sydney", "Melbourne", "Great Barrier Reef"] },
  { code: "FJ", name: "Fiji", region: "Oceania", capital: "Suva", places: ["Mamanuca Islands", "Nadi", "Suva"] },
  { code: "KI", name: "Kiribati", region: "Oceania", capital: "Tarawa", places: ["Tarawa", "Kiritimati"] },
  { code: "MH", name: "Marshall Islands", region: "Oceania", capital: "Majuro", places: ["Majuro", "Arno Atoll"] },
  { code: "FM", name: "Micronesia", region: "Oceania", capital: "Palikir", places: ["Pohnpei", "Nan Madol"] },
  { code: "NR", name: "Nauru", region: "Oceania", capital: "Yaren", places: ["Anibare Bay", "Yaren"] },
  { code: "NZ", name: "New Zealand", region: "Oceania", capital: "Wellington", places: ["Queenstown", "Auckland", "Milford Sound"] },
  { code: "PW", name: "Palau", region: "Oceania", capital: "Ngerulmud", places: ["Rock Islands", "Koror"] },
  { code: "PG", name: "Papua New Guinea", region: "Oceania", capital: "Port Moresby", places: ["Port Moresby", "Kokoda Track"] },
  { code: "WS", name: "Samoa", region: "Oceania", capital: "Apia", places: ["Apia", "To Sua Ocean Trench"] },
  { code: "SB", name: "Solomon Islands", region: "Oceania", capital: "Honiara", places: ["Honiara", "Marovo Lagoon"] },
  { code: "TO", name: "Tonga", region: "Oceania", capital: "Nukuʻalofa", places: ["Nukuʻalofa", "Vavaʻu"] },
  { code: "TV", name: "Tuvalu", region: "Oceania", capital: "Funafuti", places: ["Funafuti Atoll"] },
  { code: "VU", name: "Vanuatu", region: "Oceania", capital: "Port Vila", places: ["Port Vila", "Espiritu Santo"] },
];

export function filterWorldCountries(
  countries: WorldCountry[],
  query: string,
  region: "All" | WorldRegion
): WorldCountry[] {
  const q = query.trim().toLowerCase();
  return countries.filter((country) => {
    const matchRegion = region === "All" || country.region === region;
    if (!matchRegion) return false;
    if (!q) return true;
    return (
      country.name.toLowerCase().includes(q) ||
      country.capital.toLowerCase().includes(q) ||
      country.region.toLowerCase().includes(q) ||
      country.places.some((p) => p.toLowerCase().includes(q))
    );
  });
}

export function countryFlagEmoji(code: string): string {
  const upper = code.toUpperCase();
  if (upper.length !== 2) return "";
  return String.fromCodePoint(
    0x1f1e6 + upper.charCodeAt(0) - 65,
    0x1f1e6 + upper.charCodeAt(1) - 65
  );
}
