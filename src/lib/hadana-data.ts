export type HProduct = { id: string; name: string; brand: string; slug: string; gender: "men" | "women"; category: "fragrance" | "accessory" | "purse"; price: number; best: boolean; stock: boolean; images: string[]; variants: { size: string; price: number }[] };

export const PRODUCTS: HProduct[] = [
 {
  "id": "fec786f5-fcbb-49ed-a91f-2398631f23ed",
  "name": "Le Mâle Le Parfum Jean Paul Gaultier 125ml",
  "brand": "Jean Paul Gaultier",
  "slug": "le-m-le-le-parfum-jean-paul-gaultier-125ml",
  "gender": "men",
  "category": "fragrance",
  "price": 1350,
  "best": true,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_ff62f756-b7da-44a4-b3ea-f2eec0fa17e8-1000819725.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 130
   },
   {
    "size": "20ML",
    "price": 260
   },
   {
    "size": "30ML",
    "price": 380
   }
  ]
 },
 {
  "id": "5ef87137-170a-470d-b1a2-44cf0e7be9da",
  "name": "Bois Imperial Essential Parfums 100ml",
  "brand": "Essential Parfums",
  "slug": "bois-imperial-essential-parfums-100ml",
  "gender": "men",
  "category": "fragrance",
  "price": 1300,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_21d034d6-f699-4f15-bff4-49e6826124f5-1000819739.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 150
   },
   {
    "size": "20ML",
    "price": 300
   },
   {
    "size": "30ML",
    "price": 440
   }
  ]
 },
 {
  "id": "da6413f0-f84a-41c4-94c5-cbe2f4fd40c6",
  "name": "Boss The Scent Elixir 100ml",
  "brand": "Boss",
  "slug": "boss-the-scent-elixir-100ml",
  "gender": "men",
  "category": "fragrance",
  "price": 1100,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_fff818c4-f602-40c0-b1c0-1dc03f6a68ab-1000819740.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 140
   },
   {
    "size": "20ML",
    "price": 280
   },
   {
    "size": "30ML",
    "price": 400
   }
  ]
 },
 {
  "id": "91752245-77c2-4e1f-aa12-8a5718168b1b",
  "name": "Stronger With You Intensely Emporio Armani 100ml",
  "brand": "Emporio Armani",
  "slug": "stronger-with-you-intensely-emporio-armani-100ml",
  "gender": "men",
  "category": "fragrance",
  "price": 1100,
  "best": true,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_7aff4bc1-2d1f-4586-9c92-1f5ab0102153-1000819728.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 120
   },
   {
    "size": "20ML",
    "price": 240
   },
   {
    "size": "30ML",
    "price": 350
   }
  ]
 },
 {
  "id": "1af29744-599b-42b0-babd-6bc42f35f392",
  "name": "9pm Elixir Parfum Intense 100ml Afnan",
  "brand": "Afnan",
  "slug": "9pm-elixir-parfum-intense-100ml-afnan",
  "gender": "men",
  "category": "fragrance",
  "price": 529,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_7c675e08-4d7a-4adf-aa4d-bcd9be14356f-images-2026-11-18t154344.246.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 70
   },
   {
    "size": "20ML",
    "price": 140
   },
   {
    "size": "30ML",
    "price": 200
   }
  ]
 },
 {
  "id": "2eb6857e-ef4c-46e0-bfb7-ec5e77a60195",
  "name": "9pm Rebel Eau De Parfum 100ml Afnan",
  "brand": "Afnan",
  "slug": "9pm-rebel-eau-de-parfum-100ml-afnan",
  "gender": "men",
  "category": "fragrance",
  "price": 529,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_5b4ddcd0-d081-4d37-ad13-281b754db970-images-2026-11-18t154424.231(1).webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 70
   },
   {
    "size": "20ML",
    "price": 140
   },
   {
    "size": "30ML",
    "price": 200
   }
  ]
 },
 {
  "id": "ff4a3d85-f280-46a9-948d-71a69e4e12b2",
  "name": "9pm Night Out Extrait De De Parfum 100ml Afnan",
  "brand": "Afnan",
  "slug": "9pm-night-out-extrait-de-de-parfum-100ml-afnan",
  "gender": "men",
  "category": "fragrance",
  "price": 529,
  "best": true,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_ee5cb66e-8d7d-4e13-89de-801159098a66-images-2026-11-18t154406.675.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 70
   },
   {
    "size": "20ML",
    "price": 140
   },
   {
    "size": "30ML",
    "price": 200
   }
  ]
 },
 {
  "id": "be4e7b6b-a653-4cb1-935d-ea52ddc2bd7a",
  "name": "9pm Eau De Parfum 100ml Afnan",
  "brand": "Afnan",
  "slug": "9pm-eau-de-parfum-100ml-afnan",
  "gender": "men",
  "category": "fragrance",
  "price": 499,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_907e7693-2020-42fe-82ec-a64422a50dd5-images-2026-11-18t154400.120.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 70
   },
   {
    "size": "20ML",
    "price": 140
   },
   {
    "size": "30ML",
    "price": 200
   }
  ]
 },
 {
  "id": "415ddedf-f249-4585-a65c-340a334157a6",
  "name": "Supermacy Collector's Edition Eau De Parfum 100ml Afnan",
  "brand": "Afnan",
  "slug": "supermacy-collector-s-edition-eau-de-parfum-100ml-afnan",
  "gender": "men",
  "category": "fragrance",
  "price": 499,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_5a70ee03-6283-46e7-a61b-4eced49ac325-images-2026-11-18t155042.764.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 70
   },
   {
    "size": "20ML",
    "price": 140
   },
   {
    "size": "30ML",
    "price": 200
   }
  ]
 },
 {
  "id": "c98570a4-7e70-4034-93ff-ccdc3c59c54d",
  "name": "Hawas Ice Eau De Parfum 100ml Rasasi",
  "brand": "Rasasi",
  "slug": "hawas-ice-eau-de-parfum-100ml-rasasi",
  "gender": "men",
  "category": "fragrance",
  "price": 489,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_678e9a2a-2e86-4ac7-8f4d-69b11118f108-1000806193.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 60
   },
   {
    "size": "20ML",
    "price": 120
   },
   {
    "size": "30ML",
    "price": 170
   }
  ]
 },
 {
  "id": "4e33d1c8-1fdd-4b6d-9b16-d41191f4e473",
  "name": "Vanguard Royal Collection Eau De Parfum 100ml",
  "brand": "Maison Asrar",
  "slug": "vanguard-royal-collection-eau-de-parfum-100ml",
  "gender": "men",
  "category": "fragrance",
  "price": 449,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_e2078796-2253-494b-a8c9-b51452c59cca-1000831597.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 60
   },
   {
    "size": "20ML",
    "price": 120
   },
   {
    "size": "30ML",
    "price": 170
   }
  ]
 },
 {
  "id": "405bd55a-2374-4e1f-bd07-94e37fac0f8b",
  "name": "Rayhan Léon Eau De Parfum 100ml",
  "brand": "Rayhan",
  "slug": "rayhan-l-on-eau-de-parfum-100ml",
  "gender": "men",
  "category": "fragrance",
  "price": 399,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_ee4d836e-b937-4492-a4e1-44f3965c70fc-1000806536.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 50
   },
   {
    "size": "20ML",
    "price": 100
   },
   {
    "size": "30ML",
    "price": 140
   }
  ]
 },
 {
  "id": "dfdb318f-4e68-4cf2-bd9f-849ff19df4c2",
  "name": "Noiré Eau De Parfum 100ml Arabiyat Prestige",
  "brand": "Arabiat Prestige",
  "slug": "noir-eau-de-parfum-100ml-arabiyat-prestige",
  "gender": "men",
  "category": "fragrance",
  "price": 399,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_675b6f1b-d606-46bc-9f1f-6e854291c2cf-1000831441.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 50
   },
   {
    "size": "20ML",
    "price": 100
   },
   {
    "size": "30ML",
    "price": 150
   }
  ]
 },
 {
  "id": "e32eef10-2897-4880-be73-525d80560a1a",
  "name": "Bamboo Reflection Eau De Parfum 100ml Arabiyat Prestige",
  "brand": "Arabiat Prestige",
  "slug": "bamboo-reflection-eau-de-parfum-100ml-arabiyat-prestige",
  "gender": "men",
  "category": "fragrance",
  "price": 399,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_c487a3d5-8844-4a97-bb25-114045c52bc1-1000832601.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 50
   },
   {
    "size": "20ML",
    "price": 100
   },
   {
    "size": "30ML",
    "price": 140
   }
  ]
 },
 {
  "id": "96440a17-d1fd-4e1f-88bc-0677a1a3c666",
  "name": "Majesty Royal Collection Eau De Parfum",
  "brand": "Maison Asrar",
  "slug": "majesty-royal-collection-eau-de-parfum",
  "gender": "men",
  "category": "fragrance",
  "price": 389,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_46ac09fd-2888-4d04-adf9-07f0f947bb0b-1000831592.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 50
   },
   {
    "size": "20ML",
    "price": 100
   },
   {
    "size": "30ML",
    "price": 140
   }
  ]
 },
 {
  "id": "88a55fea-aa3c-46f7-9672-afda80656f1c",
  "name": "Marwa Eau De Parfum 100ml Arabiat Prestige",
  "brand": "Arabiat Prestige",
  "slug": "marwa-eau-de-parfum-100ml-arabiat-prestige",
  "gender": "men",
  "category": "fragrance",
  "price": 379,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_1f0e43eb-2790-4ae5-ab9c-1f61d9ba902e-1000806554.webp",
   "/hadana/p/fragrance_9e46f63c-2c10-4d82-9eab-bf5df8d0e7aa-marwa-arabiyat.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 50
   },
   {
    "size": "20ML",
    "price": 100
   },
   {
    "size": "30ML",
    "price": 140
   }
  ]
 },
 {
  "id": "2943480e-7e2f-4457-b2d4-e011dda8e52e",
  "name": "Clube De Nuit Intense Eau De Toilette 100ml",
  "brand": "Armaf",
  "slug": "clube-de-nuit-intense-eau-de-toilette-100ml",
  "gender": "men",
  "category": "fragrance",
  "price": 379,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_bbf09380-02c9-4a34-a0fb-a1411687ab15-1000806533.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 60
   },
   {
    "size": "20ML",
    "price": 120
   },
   {
    "size": "30ML",
    "price": 170
   }
  ]
 },
 {
  "id": "4447763a-1dff-4b5c-85ce-a25cd5d51051",
  "name": "Fierté Luna Eau De Parfum 80ml",
  "brand": "French Avenue",
  "slug": "fiert-luna-eau-de-parfum-80ml",
  "gender": "men",
  "category": "fragrance",
  "price": 379,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_4e47e82e-56f6-4c5f-8051-1226ef62ccb6-1000806560.webp",
   "/hadana/p/fragrance_6995b705-dc0b-4282-aedb-57f74087025b-1000806559.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 50
   },
   {
    "size": "20ML",
    "price": 100
   },
   {
    "size": "30ML",
    "price": 140
   }
  ]
 },
 {
  "id": "556c66e3-58cc-4c11-b288-e8aa23d2f5f0",
  "name": "Aromatix Extrait X Xandal De Parfum 100ml French Avenue",
  "brand": "French Avenue",
  "slug": "aromatix-extrait-x-xandal-de-parfum-100ml-french-avenue",
  "gender": "men",
  "category": "fragrance",
  "price": 369,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_c49a5739-55be-4fb3-95a5-2e9171350670-images-2026-11-18t154231.773(1).webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 50
   },
   {
    "size": "20ML",
    "price": 100
   },
   {
    "size": "30ML",
    "price": 140
   }
  ]
 },
 {
  "id": "41ed8b27-0a6e-4b66-8b2e-f453bae3a998",
  "name": "Wadi Eau De Parfum 100ml Maison Asrar",
  "brand": "Maison Asrar",
  "slug": "wadi-eau-de-parfum-100ml-maison-asrar",
  "gender": "men",
  "category": "fragrance",
  "price": 349,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_f94d6fdd-3077-4038-a55f-230a4bdf7a39-images-2026-11-18t154906.408.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 50
   },
   {
    "size": "20ML",
    "price": 100
   },
   {
    "size": "30ML",
    "price": 140
   }
  ]
 },
 {
  "id": "20372ec4-c5e3-45f2-ae1b-9f1cbc92e333",
  "name": "Prada Paradoxe Intense 90ml",
  "brand": "Prada",
  "slug": "prada-paradoxe-intense-90ml",
  "gender": "women",
  "category": "fragrance",
  "price": 1480,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_7fed5bea-7774-44b2-94a7-ad2d5383a1b3-1000819748.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 170
   },
   {
    "size": "20ML",
    "price": 240
   },
   {
    "size": "30ML",
    "price": 400
   }
  ]
 },
 {
  "id": "04f21f2d-c20a-45a8-9c4a-48eedae9e7e1",
  "name": "L'interdit Rouge Eau De Parfum Givenchy 80ml",
  "brand": "Givenchy",
  "slug": "l-interdit-rouge-eau-de-parfum-givenchy-80ml",
  "gender": "women",
  "category": "fragrance",
  "price": 1450,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_c8a0bbbf-f3e3-4213-aa8c-3f4f150521d2-1000819741.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 180
   },
   {
    "size": "20ML",
    "price": 260
   },
   {
    "size": "30ML",
    "price": 430
   }
  ]
 },
 {
  "id": "a65bebc9-9f7a-4747-a29b-f73ca18dc629",
  "name": "Burberry Her Parfum 100ml",
  "brand": "Burberry",
  "slug": "burberry-her-parfum-100ml",
  "gender": "women",
  "category": "fragrance",
  "price": 1300,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_f3baea63-8888-4f36-a165-6cd9115e0dc9-1000819749.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 100
   },
   {
    "size": "20ML",
    "price": 200
   },
   {
    "size": "30ML",
    "price": 290
   }
  ]
 },
 {
  "id": "7fc2b3ba-f6a6-4590-a0ef-a5d8d26fc860",
  "name": "Cursed Eau De Parfum 100ml Arabiyat Prestige",
  "brand": "Arabiyat Prestige",
  "slug": "cursed-eau-de-parfum-100ml-arabiyat-prestige",
  "gender": "women",
  "category": "fragrance",
  "price": 359,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_241f065b-cb09-45bf-8ca9-5595f1db9d9e-arabiyat-prestige-unisex-cursed-edp-3-4-oz-fragrances-6295156400437.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 50
   },
   {
    "size": "20ML",
    "price": 100
   },
   {
    "size": "30ML",
    "price": 140
   }
  ]
 },
 {
  "id": "7a7314d4-6835-43b6-baf1-65978a9c3686",
  "name": "Bahiya Garnet Eau De Parfum 100ml Arabiyat Prestige",
  "brand": "Arabiyat Prestige",
  "slug": "bahiya-garnet-eau-de-parfum-100ml-arabiyat-prestige",
  "gender": "women",
  "category": "fragrance",
  "price": 359,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_f397d866-e64d-4604-8cc9-681dfd4cbf12-l0cocifuqfcq.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 50
   },
   {
    "size": "20ML",
    "price": 100
   },
   {
    "size": "30ML",
    "price": 140
   }
  ]
 },
 {
  "id": "5c8b89e1-91d1-4eae-af5c-32d8817a6e48",
  "name": "Vanilla Aura Eau De Parfum 100ml",
  "brand": "Maison Asrar",
  "slug": "vanilla-aura-eau-de-parfum-100ml",
  "gender": "women",
  "category": "fragrance",
  "price": 319,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_74edb645-618a-4e8d-9f5f-4a97494a2580-1000808189.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 30
   },
   {
    "size": "20ML",
    "price": 60
   },
   {
    "size": "30ML",
    "price": 80
   }
  ]
 },
 {
  "id": "fb28009e-d7e6-4ce9-97eb-5ddbd3c375c0",
  "name": "Tharwah Gold Eau De Parfum",
  "brand": "100ml",
  "slug": "tharwah-gold-eau-de-parfum",
  "gender": "women",
  "category": "fragrance",
  "price": 299,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_c053279e-96f7-47bb-90eb-da65af4f1ac9-1000808161.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 50
   },
   {
    "size": "20ML",
    "price": 100
   },
   {
    "size": "30ML",
    "price": 140
   }
  ]
 },
 {
  "id": "996f7871-9acb-471e-8663-b8447db82c28",
  "name": "Provence Dor Eau De Parfum 200ml",
  "brand": "Jean Antoin",
  "slug": "provence-dor-eau-de-parfum-200ml",
  "gender": "women",
  "category": "fragrance",
  "price": 299,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_1f2958c5-daf5-4142-9026-ae5f2a05eff2-1000808184.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 30
   },
   {
    "size": "20ML",
    "price": 60
   },
   {
    "size": "30ML",
    "price": 80
   }
  ]
 },
 {
  "id": "ea96b743-b1ed-4ef3-8562-386a63ffc9e3",
  "name": "Atheeri Eau De Parfum 100ml",
  "brand": "Lattafa",
  "slug": "atheeri-eau-de-parfum-100ml",
  "gender": "women",
  "category": "fragrance",
  "price": 299,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_85eeb905-85c4-4294-a974-874586860dbc-1000832750.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 40
   },
   {
    "size": "20ML",
    "price": 80
   },
   {
    "size": "30ML",
    "price": 110
   }
  ]
 },
 {
  "id": "9c3a4a2d-6fd8-4945-9d3b-65c5dc2aae08",
  "name": "Delice Volé Eau De Parfum 85ml Johan.b Paris",
  "brand": "Johan.b Paris",
  "slug": "delice-vol-eau-de-parfum-85ml-johan-b-paris",
  "gender": "women",
  "category": "fragrance",
  "price": 259,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_049e3604-6f19-405a-8fed-150e7da56cc7-delice-vole-packshot-prestige.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 40
   },
   {
    "size": "20ML",
    "price": 80
   },
   {
    "size": "30ML",
    "price": 110
   }
  ]
 },
 {
  "id": "125dabcb-34aa-4ef1-927f-e88f2779359d",
  "name": "Khamrah Eau De Parfum 100ml Lattafa",
  "brand": "Lattafa",
  "slug": "khamrah-eau-de-parfum-100ml-lattafa",
  "gender": "women",
  "category": "fragrance",
  "price": 249,
  "best": true,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_08ec3326-e190-4bdb-ab79-377fe6cc6c37-lattafa_khamrah_f_1200x1200.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 40
   },
   {
    "size": "20ML",
    "price": 80
   },
   {
    "size": "30ML",
    "price": 110
   }
  ]
 },
 {
  "id": "32777525-f510-484c-9480-0e486c5e658b",
  "name": "Eclaire Eau De Parfum 100ml Lattafa",
  "brand": "Lattafa",
  "slug": "eclaire-eau-de-parfum-100ml-lattafa",
  "gender": "women",
  "category": "fragrance",
  "price": 249,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_e098e201-00c3-4626-8115-5268cf2f0ef1-images-2026-11-18t184919.091.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 40
   },
   {
    "size": "20ML",
    "price": 80
   },
   {
    "size": "30ML",
    "price": 110
   }
  ]
 },
 {
  "id": "99d2d655-fcbe-49ee-9890-1823441cd3c2",
  "name": "Vanilla Freak Give Me Gourmand Eau De Parfum 75ml Lattafa",
  "brand": "Lattafa",
  "slug": "vanilla-freak-give-me-gourmand-eau-de-parfum-75ml-lattafa",
  "gender": "women",
  "category": "fragrance",
  "price": 239,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_4010734e-4db2-45e4-8828-06d870a319b1-images-2026-11-18t182407.467.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 50
   },
   {
    "size": "20ML",
    "price": 100
   },
   {
    "size": "30ML",
    "price": 140
   }
  ]
 },
 {
  "id": "38bf0e42-8c5b-4962-8b76-3204f73a6c61",
  "name": "Whipped Pleasure Give Me Gourmand Eau De Parfum 75ml Lattafa",
  "brand": "Lattafa",
  "slug": "whipped-pleasure-give-me-gourmand-eau-de-parfum-75ml-lattafa",
  "gender": "women",
  "category": "fragrance",
  "price": 239,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_63075ece-37fc-4124-8680-8fa1c10cd45d-images-2026-11-18t182337.749.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 50
   },
   {
    "size": "20ML",
    "price": 100
   },
   {
    "size": "30ML",
    "price": 140
   }
  ]
 },
 {
  "id": "63307dc4-e044-4bad-ba1c-5dcf9482a76e",
  "name": "Choco Overdose Give Me Gourmand Eau De Parfum 75ml Lattafa",
  "brand": "Lattafa",
  "slug": "choco-overdose-give-me-gourmand-eau-de-parfum-75ml-lattafa",
  "gender": "women",
  "category": "fragrance",
  "price": 239,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_860c9535-6cb8-4195-ba13-713a63c57257-images-2026-11-18t182454.052.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 50
   },
   {
    "size": "20ML",
    "price": 100
   },
   {
    "size": "30ML",
    "price": 140
   }
  ]
 },
 {
  "id": "8da7fc1a-d5b5-4b60-a6ae-710626d6bd64",
  "name": "Cookie Crave Give Me Gourmand Eau De Parfum 75ml Lattafa",
  "brand": "Lattafa",
  "slug": "cookie-crave-give-me-gourmand-eau-de-parfum-75ml-lattafa",
  "gender": "women",
  "category": "fragrance",
  "price": 239,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_dde0c288-6aac-4b77-b4ca-d4f6062f83a8-images-2026-11-18t182431.255.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 50
   },
   {
    "size": "20ML",
    "price": 100
   },
   {
    "size": "30ML",
    "price": 140
   }
  ]
 },
 {
  "id": "25b85e11-bd7c-4fa8-bfe8-d1ab2724e778",
  "name": "Dynasty Eau De Parfum 100ml Lattafa",
  "brand": "Lattafa",
  "slug": "dynasty-eau-de-parfum-100ml-lattafa",
  "gender": "women",
  "category": "fragrance",
  "price": 229,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_7cd2c608-85f3-47c8-93b4-7264367fe78a-o.112859.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 40
   },
   {
    "size": "20ML",
    "price": 80
   },
   {
    "size": "30ML",
    "price": 110
   }
  ]
 },
 {
  "id": "21507c1f-8e87-4f10-af39-7ae5edf57699",
  "name": "Yara Eau De Parfum 100ml Lattafa",
  "brand": "Lattafa",
  "slug": "yara-eau-de-parfum-100ml-lattafa",
  "gender": "women",
  "category": "fragrance",
  "price": 219,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_7c328845-fb30-4dde-91a4-215832782418-yara-eau-de-parfum-lattafa1.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 40
   },
   {
    "size": "20ML",
    "price": 80
   },
   {
    "size": "30ML",
    "price": 110
   }
  ]
 },
 {
  "id": "28670cfb-d74c-4fe5-ba3c-9d09b2e63a04",
  "name": "Léonie Eau De Parfum 100ml Maison Alhambra",
  "brand": "Maison Alhambra",
  "slug": "l-onie-eau-de-parfum-100ml-maison-alhambra",
  "gender": "women",
  "category": "fragrance",
  "price": 219,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_305de2cd-a550-4b40-b2e4-9a369feaba85-d69949be-5f0f-4aef-bf33-9e7a6be7ac14.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 30
   },
   {
    "size": "20ML",
    "price": 60
   },
   {
    "size": "30ML",
    "price": 80
   }
  ]
 },
 {
  "id": "62a5174b-4f52-454f-b159-17ce1a1922dc",
  "name": "Badee Al Oud Noble Blush Eau De Parfum 100ml Lattafa",
  "brand": "Lattafa",
  "slug": "badee-al-oud-noble-blush-eau-de-parfum-100ml-lattafa",
  "gender": "women",
  "category": "fragrance",
  "price": 219,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/fragrance_a9cd0e23-e637-4bda-a931-604b2a166167-1000808181.webp"
  ],
  "variants": [
   {
    "size": "10ML",
    "price": 40
   },
   {
    "size": "20ML",
    "price": 80
   },
   {
    "size": "30ML",
    "price": 110
   }
  ]
 },
 {
  "id": "8cf0ba1d-c86f-4327-82fe-c89ba4fb166e",
  "name": "Boss Peak Chronographe",
  "brand": "Hugo Boss",
  "slug": "boss-peak-chronographe",
  "gender": "men",
  "category": "accessory",
  "price": 449,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_11d59afd-6720-43ac-b1e1-4a30d12df8fb-1000837084.webp",
   "/hadana/p/accessory_7018874e-ca4f-4590-acae-b30c3c4dd3bc-1000837088.webp"
  ],
  "variants": []
 },
 {
  "id": "95b0aebc-948a-4e4d-9861-2d831b6d7520",
  "name": "Benyar Chronographe",
  "brand": "Benyar",
  "slug": "benyar-chronographe",
  "gender": "men",
  "category": "accessory",
  "price": 399,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_b2eaeb9e-efc2-429e-b4a0-ab7a85e873bb-1000809958.webp"
  ],
  "variants": []
 },
 {
  "id": "d176be54-3fa6-4fc6-9f28-f610db1b5ab5",
  "name": "Gc Pour Homme",
  "brand": "Gc Pour Homme",
  "slug": "gc-pour-homme",
  "gender": "men",
  "category": "accessory",
  "price": 379,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_06378103-c9d0-4629-8b20-2c27795784cc-1000841911.webp"
  ],
  "variants": []
 },
 {
  "id": "95cb214f-ca07-4d55-8c7c-f618b33e0756",
  "name": "BENYAR 5226",
  "brand": "Benyar",
  "slug": "benyar-5226",
  "gender": "men",
  "category": "accessory",
  "price": 349,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_8e090bed-8e00-4f23-a3d1-8d24df944df0-1000842533.webp"
  ],
  "variants": []
 },
 {
  "id": "5e83a928-8b0a-43db-8679-ca1f6b6ddcd5",
  "name": "Extri Black",
  "brand": "Extri",
  "slug": "extri-black",
  "gender": "men",
  "category": "accessory",
  "price": 349,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_691173e4-d273-4277-aaf5-cd64d3cf317c-1000812990.webp",
   "/hadana/p/accessory_28fc01d8-72a5-46da-a203-4abb2134af2e-1000812989.webp"
  ],
  "variants": []
 },
 {
  "id": "6947c20c-34b3-4801-8c0d-41535e84213a",
  "name": "BENYAR BY-5214E Montre Homme Chronographe Étanche En Acier Inoxydable – Marron & Bronze",
  "brand": "Benyar",
  "slug": "benyar-by-5214e-montre-homme-chronographe-tanche-en-acier-inoxydable-marron-bronze",
  "gender": "men",
  "category": "accessory",
  "price": 349,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_bffc7cff-faec-4b79-b611-ace47dbbeb6a-1000837080.webp"
  ],
  "variants": []
 },
 {
  "id": "51047d1b-d55d-4755-a8f7-8bb5481f3d1c",
  "name": "BENYAR BY-5221A Montre Homme Classique Étanche En Acier Inoxydable – Noir",
  "brand": "Benyar",
  "slug": "benyar-by-5221a-montre-homme-classique-tanche-en-acier-inoxydable-noir",
  "gender": "men",
  "category": "accessory",
  "price": 349,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_d118bd12-9eb3-4fe1-a0f8-36657d1bc5b9-1000842453.webp"
  ],
  "variants": []
 },
 {
  "id": "6c444b85-8fcf-4b8f-a1e7-38fea9bff62b",
  "name": "BENYAR BY-5213 Montre Homme Chronographe Bracelet Cuir",
  "brand": "Benyar",
  "slug": "benyar-by-5213-montre-homme-chronographe-bracelet-cuir",
  "gender": "men",
  "category": "accessory",
  "price": 349,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_e537d75e-ac33-417c-a868-a5f1cb63c59c-1000841886.webp"
  ],
  "variants": []
 },
 {
  "id": "ebbdcf2f-b6ce-4afa-a889-9383035db2c8",
  "name": "Reward VIP",
  "brand": "Reward",
  "slug": "reward-vip",
  "gender": "men",
  "category": "accessory",
  "price": 349,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_14fb2317-a8ae-49b0-8b03-9f00052ab270-1000841941.webp"
  ],
  "variants": []
 },
 {
  "id": "56f3a396-da77-4b80-8b54-ef3265f8acb4",
  "name": "Cartier Santos",
  "brand": "Cartier",
  "slug": "cartier-santos",
  "gender": "men",
  "category": "accessory",
  "price": 299,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_dfa39f13-e27a-407b-b4f9-1fff9700637a-1000813020.webp",
   "/hadana/p/accessory_11cc2817-f943-4405-9e41-a15f39bc87f2-1000813021.webp"
  ],
  "variants": []
 },
 {
  "id": "21276e89-8f1f-462b-a3c9-bfeea31f0752",
  "name": "Patek Philippe Nautilus Automatic",
  "brand": "Patek Philippe",
  "slug": "patek-philippe-nautilus-automatic",
  "gender": "men",
  "category": "accessory",
  "price": 299,
  "best": true,
  "stock": true,
  "images": [
   "/hadana/p/accessory_dcd84c3d-2eee-4028-8032-122b35edf720-1000837078.webp"
  ],
  "variants": []
 },
 {
  "id": "c03f04a7-20cc-49db-a497-1e56b325cb8c",
  "name": "Ballon Bleu De Cartier",
  "brand": "Cartier",
  "slug": "ballon-bleu-de-cartier",
  "gender": "men",
  "category": "accessory",
  "price": 269,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_fcb22330-6a92-4dd8-a7fe-ddd52caed2cd-1000813059.webp",
   "/hadana/p/accessory_1d97afb1-ac3f-428f-b502-886076028adb-1000813060.webp"
  ],
  "variants": []
 },
 {
  "id": "2c5bd41b-78b1-4129-a833-1ecc9f11b2cf",
  "name": "Guess Headline",
  "brand": "Guess",
  "slug": "guess-headline",
  "gender": "men",
  "category": "accessory",
  "price": 249,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_c84328c4-12c2-4699-8d18-d240ab16bfda-1000813024.webp"
  ],
  "variants": []
 },
 {
  "id": "f6ef55a9-332a-45c5-a91c-dcf449bac2ce",
  "name": "Hublot Classic Fusion Orlinski",
  "brand": "Hublot",
  "slug": "hublot-classic-fusion-orlinski",
  "gender": "men",
  "category": "accessory",
  "price": 249,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_add644dc-30a2-46c0-852c-670e1cce22f2-1000841896.webp"
  ],
  "variants": []
 },
 {
  "id": "aab07161-887a-4a67-b12e-50108d582d4c",
  "name": "Audemars Piguet Full Black",
  "brand": "Audemars Piguet",
  "slug": "audemars-piguet-full-black",
  "gender": "men",
  "category": "accessory",
  "price": 219,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_c95fed57-24df-4b38-8fad-a395bbc72776-1000813017.webp",
   "/hadana/p/accessory_c02834bf-dbe0-4f7c-97fd-546fc987f519-1000813018.webp"
  ],
  "variants": []
 },
 {
  "id": "ec7d4f08-ae37-45ec-b5b3-0700f98eec52",
  "name": "Emporio Armani Silver",
  "brand": "Emporio Armani",
  "slug": "emporio-armani-silver",
  "gender": "women",
  "category": "accessory",
  "price": 349,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_99e26f63-189c-4d08-b390-32570c7fa9a9-1000814129.webp"
  ],
  "variants": []
 },
 {
  "id": "d5925204-7c65-4c93-9d3f-3020ceba7d57",
  "name": "Tommy Hilfiger Lynn",
  "brand": "Tommy Hilfiger",
  "slug": "tommy-hilfiger-lynn",
  "gender": "women",
  "category": "accessory",
  "price": 319,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_bc06ac93-216c-484d-8f05-cf030b4be0f9-1000814142.webp"
  ],
  "variants": []
 },
 {
  "id": "18a3fa35-db39-4266-a6d5-e60fc14dadfd",
  "name": "Orsga Gold",
  "brand": "Orsga",
  "slug": "orsga-gold",
  "gender": "women",
  "category": "accessory",
  "price": 299,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_7bd3009c-0ead-4988-ac1f-256614179829-1000842481.webp"
  ],
  "variants": []
 },
 {
  "id": "e126d141-d1e0-4faa-89e8-2f1fb1eee0f0",
  "name": "ORSGA, Dotée D'un Cadran Argenté Texturé, D'aiguilles Bleues, D'un Chiffre Romain XII Et D'un Bracelet En Cuir Noir",
  "brand": "Orsga",
  "slug": "orsga-dot-e-d-un-cadran-argent-textur-d-aiguilles-bleues-d-un-chiffre-romain-xii-et-d-un-bracelet-en-cuir-noir",
  "gender": "women",
  "category": "accessory",
  "price": 299,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_5956c7e9-8ebd-4096-b988-829f4c6622f0-1000842507.webp"
  ],
  "variants": []
 },
 {
  "id": "6d0d8738-ae5e-4b76-841a-076e32548f5e",
  "name": "Mini Focus MF0334L Argentée",
  "brand": "Mini Focus",
  "slug": "mini-focus-mf0334l-argent-e",
  "gender": "women",
  "category": "accessory",
  "price": 299,
  "best": true,
  "stock": true,
  "images": [
   "/hadana/p/accessory_29956526-fd85-47bc-8306-b6e705a1b8e1-1000837099.webp"
  ],
  "variants": []
 },
 {
  "id": "0d8c8b19-32f4-4a4d-8df7-efc3ef91293d",
  "name": "Daniel Wellington DW00100465",
  "brand": "Daniel Wellington",
  "slug": "daniel-wellington-dw00100465",
  "gender": "women",
  "category": "accessory",
  "price": 299,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_7ace7f35-11fb-42ad-93de-336c6339a572-1000842471.webp"
  ],
  "variants": []
 },
 {
  "id": "53af1637-8765-422b-97c5-9562c872da41",
  "name": "Mini Focus - Bracelet Fine - Argenté - Acier Inoxydable",
  "brand": "Mini Focus",
  "slug": "mini-focus-bracelet-fine-argent-acier-inoxydable",
  "gender": "women",
  "category": "accessory",
  "price": 299,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_9b74c4e0-9e7f-486a-b99b-f7a2041927ac-1000837116.webp"
  ],
  "variants": []
 },
 {
  "id": "8d96858f-9697-4365-b171-deeec8aca99c",
  "name": "Michael Kors Gold",
  "brand": "Michael Kors",
  "slug": "michael-kors-gold",
  "gender": "women",
  "category": "accessory",
  "price": 269,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_d9d8e36a-70a6-4b8d-be68-f4cd48ff529d-1000814130.webp"
  ],
  "variants": []
 },
 {
  "id": "352b6b05-5275-4523-9855-a13835cee049",
  "name": "Cartier Baignoire",
  "brand": "Cartier",
  "slug": "cartier-baignoire",
  "gender": "women",
  "category": "accessory",
  "price": 249,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_5fa81941-5b02-4e9b-b9ed-56b5077489d4-1000814144.webp"
  ],
  "variants": []
 },
 {
  "id": "a3024331-fbc1-4089-8bcb-40dcb065674f",
  "name": "Audemars Piguet Royal Oak Selfwinding",
  "brand": "Audemars Piguet",
  "slug": "audemars-piguet-royal-oak-selfwinding",
  "gender": "women",
  "category": "accessory",
  "price": 219,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_def645dd-f702-4510-9007-8d1c6c96111e-1000842531.webp"
  ],
  "variants": []
 },
 {
  "id": "966d9d9e-495d-425b-8f00-ac476d56d701",
  "name": "CARTlER TANK | MARRON",
  "brand": "Cartier",
  "slug": "cartler-tank-marron",
  "gender": "women",
  "category": "accessory",
  "price": 219,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_dfd93787-a0e1-47d6-8f2e-51d2131be223-1000814158.webp",
   "/hadana/p/accessory_1fba8efb-dbab-40c9-81d5-edb4700e8702-1000814159.webp"
  ],
  "variants": []
 },
 {
  "id": "76c03488-bb38-4cf1-95b6-9caf68e017bc",
  "name": "CARTlER TANK",
  "brand": "Cartier",
  "slug": "cartler-tank",
  "gender": "women",
  "category": "accessory",
  "price": 219,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_5fce0212-4837-4f42-98a0-9724dc9d2b76-1000814160.webp",
   "/hadana/p/accessory_18592f1a-3ec1-44c8-98f6-e7b6f18e9a89-1000814162.webp"
  ],
  "variants": []
 },
 {
  "id": "440a8a39-c83d-471e-b1ee-9f0faa7cf1b7",
  "name": "Emporio Armani Gianni T-Bar",
  "brand": "Emporio Armani",
  "slug": "emporio-armani-gianni-t-bar",
  "gender": "women",
  "category": "accessory",
  "price": 219,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_6d0beaf1-d6aa-4888-9582-47dc0c55d2c5-1000837130.webp"
  ],
  "variants": []
 },
 {
  "id": "3fdf976a-4214-4bf2-9257-189ae7a84b7d",
  "name": "Patek Philippe Nautilis Cardan Noir",
  "brand": "Patek Philippe",
  "slug": "patek-philippe-nautilis-cardan-noir",
  "gender": "women",
  "category": "accessory",
  "price": 219,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_3ecad220-2bf9-434e-8fd3-ac489453f1f7-1000842525.webp"
  ],
  "variants": []
 },
 {
  "id": "91968b21-ae9b-4b6e-8914-f2ce1f157d92",
  "name": "Michael Kors Bradshaw",
  "brand": "Michael Kors",
  "slug": "michael-kors-bradshaw",
  "gender": "women",
  "category": "accessory",
  "price": 159,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_ff2b3ac7-9ee3-4655-b477-9c80aea27e07-1000842516.webp"
  ],
  "variants": []
 },
 {
  "id": "c55df5f2-972e-48e5-a119-c5af693e434e",
  "name": "Bracelet+bag",
  "brand": "Xeping",
  "slug": "bracelet-bag",
  "gender": "women",
  "category": "accessory",
  "price": 149,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/accessory_07de26b5-efce-4bb6-a528-2507a91c5709-1000809955.webp"
  ],
  "variants": []
 },
 {
  "id": "694090c3-d71d-4012-8b30-426314d74cac",
  "name": "Saint Laurent Bon Qualité Avec Boîte",
  "brand": "Saint Laurent",
  "slug": "saint-laurent-bon-qualit-avec-bo-te",
  "gender": "women",
  "category": "purse",
  "price": 449,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_95272c81-3ab8-4b1d-97e3-146a6c19bc7a-1000837064.webp"
  ],
  "variants": []
 },
 {
  "id": "da2537fe-35f6-4b84-ba2c-196353541070",
  "name": "Fendi Bon Qualité Avec Boîte",
  "brand": "Fendi",
  "slug": "fendi-bon-qualit-avec-bo-te",
  "gender": "women",
  "category": "purse",
  "price": 449,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_e9d55235-6bac-4ee3-bb79-99edcdd5cf36-1000817458.webp"
  ],
  "variants": []
 },
 {
  "id": "2048b8e7-d072-4d28-a91e-41ad9cbede49",
  "name": "Michael Kors Bon Qualité Avec Boîte",
  "brand": "Michael Kors",
  "slug": "michael-kors-bon-qualit-avec-bo-te",
  "gender": "women",
  "category": "purse",
  "price": 449,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_c8e07fbf-94b9-438c-a5a1-37d6037c8463-1000817457.webp"
  ],
  "variants": []
 },
 {
  "id": "32078d08-2dc0-4d48-aa0b-b94998d26bd2",
  "name": "Fendi Bon Qualité Avec Boîte",
  "brand": "Fendi",
  "slug": "fendi-bon-qualit-avec-bo-te",
  "gender": "women",
  "category": "purse",
  "price": 449,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_69d1ee21-20ca-42f9-9c91-eb8381477d9a-1000817522.webp"
  ],
  "variants": []
 },
 {
  "id": "8bc5c820-bcd9-4c21-a9f1-01f9ee8c17ce",
  "name": "Guess Bon Qualité",
  "brand": "Guess",
  "slug": "guess-bon-qualit",
  "gender": "women",
  "category": "purse",
  "price": 449,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_159b6c40-cab2-4708-a15c-6ac326d764f5-1000837067.webp"
  ],
  "variants": []
 },
 {
  "id": "bb607248-2860-4487-b4a3-f542a4aa168f",
  "name": "Fendi O’Lock Swing Bon Qualité Avec Boîte",
  "brand": "Fendi Roma",
  "slug": "fendi-o-lock-swing-bon-qualit-avec-bo-te",
  "gender": "women",
  "category": "purse",
  "price": 449,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_a44ff6c8-1700-44e3-bdf2-1a1063e8c2f4-1000817532.webp"
  ],
  "variants": []
 },
 {
  "id": "9fa17fad-aa24-45d0-953a-41b395647990",
  "name": "CELINE Teen Triomphe Bon Qualité Avec Boîte",
  "brand": "Celine",
  "slug": "celine-teen-triomphe-bon-qualit-avec-bo-te",
  "gender": "women",
  "category": "purse",
  "price": 449,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_9d7fa077-4e69-4ae9-8c02-f96d5e173a31-1000814617.webp",
   "/hadana/p/purse_52740c4d-1601-4225-9d8e-c97398149cfb-1000814615.webp",
   "/hadana/p/purse_787d025e-f7f3-42af-9c3b-e9af35db0a67-1000814614.webp"
  ],
  "variants": []
 },
 {
  "id": "f4f88d65-12ae-40df-8904-3eab7e8f9d65",
  "name": "Louis Vuitton Alma BB Bon Qualité Avec Boîte",
  "brand": "Louis Vuitton",
  "slug": "louis-vuitton-alma-bb-bon-qualit-avec-bo-te",
  "gender": "women",
  "category": "purse",
  "price": 449,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_bd091e01-6165-4a51-9b1a-87d23a1f3c82-1000836979.webp"
  ],
  "variants": []
 },
 {
  "id": "95436fb4-7ae5-42c8-afd1-5c36ba500f12",
  "name": "Coach Tabby Bon Qualité Avec Boîte",
  "brand": "Coach",
  "slug": "coach-tabby-bon-qualit-avec-bo-te",
  "gender": "women",
  "category": "purse",
  "price": 449,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_df6ad909-1b74-4a26-9d41-26d6496be809-1000814625.webp"
  ],
  "variants": []
 },
 {
  "id": "d86ba5c2-ba1f-47dd-babe-9ad6925da896",
  "name": "Louis Vuitton Lockit BB Bon Qualité Avec Boîte",
  "brand": "Louis Vuitton",
  "slug": "louis-vuitton-lockit-bb-bon-qualit-avec-bo-te",
  "gender": "women",
  "category": "purse",
  "price": 449,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_dc5a5873-590e-49b7-9e47-cd86c259c1b9-1000814619.webp"
  ],
  "variants": []
 },
 {
  "id": "b954bf82-e444-4247-8041-cc5ac87b0b58",
  "name": "Pinko Bon Qualité Avec Boîte",
  "brand": "Pinko",
  "slug": "pinko-bon-qualit-avec-bo-te",
  "gender": "women",
  "category": "purse",
  "price": 449,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_f1f617f6-830b-4b26-83a3-8e40ae260cc8-1000817064.webp",
   "/hadana/p/purse_3167a1f9-a391-46d6-8650-be00016bfdda-1000817067.webp",
   "/hadana/p/purse_32c3f4a7-0dcd-4046-ab03-00b203cf4bfd-1000817066.webp",
   "/hadana/p/purse_539661e1-1cfa-45cc-92c7-7cf13ce8ce0f-1000817063.webp",
   "/hadana/p/purse_a5230331-3d36-4472-982b-3737e97ecf01-1000817061.webp"
  ],
  "variants": []
 },
 {
  "id": "e475a1b1-d362-4b2e-9e8e-550e7d9fe70a",
  "name": "Hermes Birkin Bon Qualité Avec Boîte",
  "brand": "Hermès",
  "slug": "hermes-birkin-bon-qualit-avec-bo-te",
  "gender": "women",
  "category": "purse",
  "price": 449,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_61638707-f1c2-4cbe-972a-2c2f769ceae4-1000837066.webp"
  ],
  "variants": []
 },
 {
  "id": "5c26eb14-303b-485a-a03c-99d3fc9ef741",
  "name": "Fendi Bon Qualité Avec Boîte",
  "brand": "Fendi",
  "slug": "fendi-bon-qualit-avec-bo-te",
  "gender": "women",
  "category": "purse",
  "price": 449,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_19f05546-d84f-47b5-8a06-3a9421172b12-1000817077.webp",
   "/hadana/p/purse_0df027bb-5d03-4101-9590-b9e0527ce915-1000817431.webp",
   "/hadana/p/purse_4736e1a3-6b21-4349-81a4-28d93b9dad78-1000817430.webp",
   "/hadana/p/purse_5444d94a-ffaf-46cb-b285-ebb325582118-1000817432.webp"
  ],
  "variants": []
 },
 {
  "id": "bcef76dc-a337-4dc8-b942-da4c8bbc6cbc",
  "name": "Cristina Olk Original",
  "brand": "Cristina Olk",
  "slug": "cristina-olk-original",
  "gender": "women",
  "category": "purse",
  "price": 329,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_833df830-4a07-4b31-9e4b-007f97489553-1000819669.webp"
  ],
  "variants": []
 },
 {
  "id": "749f5a63-70a5-4bed-acc2-dbdcb9c6dae1",
  "name": "Cristina Olk Original",
  "brand": "Cristina Olk",
  "slug": "cristina-olk-original",
  "gender": "women",
  "category": "purse",
  "price": 329,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_3f308627-9238-4915-9ca0-c2e2967026f1-1000819084.webp"
  ],
  "variants": []
 },
 {
  "id": "5a3643f8-9029-48ca-8ad6-5c17ab2c38c2",
  "name": "David Jones Paris Original",
  "brand": "David Jones Paris",
  "slug": "david-jones-paris-original",
  "gender": "women",
  "category": "purse",
  "price": 319,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_06c8e7f6-09ca-450c-8706-dc12e5b039e5-1000818038.webp",
   "/hadana/p/purse_47ed78e7-ce10-4ab1-81f0-c3ded782f203-1000818039.webp"
  ],
  "variants": []
 },
 {
  "id": "023203d6-b00c-4e0e-8a13-7f7ffe06037a",
  "name": "Cristina Olk Original",
  "brand": "Cristina Olk",
  "slug": "cristina-olk-original",
  "gender": "women",
  "category": "purse",
  "price": 319,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_db962566-52fe-4076-b7eb-e3d2a172132b-1000819093.webp",
   "/hadana/p/purse_3a1afee7-8da0-4ee1-bda3-108d99e8008c-1000819094.webp"
  ],
  "variants": []
 },
 {
  "id": "00e88368-dca4-4b57-bc93-842f7b9be03e",
  "name": "ERICK&CO Original",
  "brand": "ERICK&CO",
  "slug": "erick-co-original",
  "gender": "women",
  "category": "purse",
  "price": 319,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_0eb3fd05-855d-44f0-bcba-352be8cfa9ad-1000836807.webp",
   "/hadana/p/purse_cfb1b98c-443c-4b72-aa10-54e7b3a1fb09-1000836808.webp"
  ],
  "variants": []
 },
 {
  "id": "27db88e8-13d7-44c6-b7cf-b1d8d7fd1b00",
  "name": "David Jones Paris Original",
  "brand": "David Jones Paris",
  "slug": "david-jones-paris-original",
  "gender": "women",
  "category": "purse",
  "price": 319,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_867abce8-3768-4720-9c27-e5ca1cd7645f-1000819675.webp"
  ],
  "variants": []
 },
 {
  "id": "9273c956-e119-401b-a2df-0ea0f744ec10",
  "name": "Paula Rossi Original",
  "brand": "Paula Rossi",
  "slug": "paula-rossi-original",
  "gender": "women",
  "category": "purse",
  "price": 319,
  "best": false,
  "stock": true,
  "images": [
   "/hadana/p/purse_f3057811-bb46-415e-8a3d-761f922b7474-1000819687.webp"
  ],
  "variants": []
 }
];
