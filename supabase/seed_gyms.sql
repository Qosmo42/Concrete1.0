-- ============================================================================
-- 港力 HKBarbell — Seed All 256 Hong Kong Gyms (Unverified Facts Stripped)
-- Includes 160 24/7 Fitness, 28 Snap Fitness, 22 Anytime, 19 EFX24, 13 GO24/ONYX, 10 Pure, 4 Independent
-- Safe to re-run (updates constraints & keeps verified owner rows intact)
-- ============================================================================
alter table public.gyms drop constraint if exists gyms_region_check;
alter table public.gyms
  add constraint gyms_region_check
  check (region in ('hk-island', 'kowloon', 'new-territories', 'islands'));

alter table public.gyms drop constraint if exists gyms_chain_check;
alter table public.gyms
  add constraint gyms_chain_check
  check (chain in ('247', 'anytime', 'efx24', 'snap', 'go24', 'pure', 'independent'));

insert into public.gyms (
  id, chain, name_zh, name_en, region, district, mtr_zh, mtr_en,
  drop_in_hkd, monthly_hkd, chalk_ok, combo_rack, calibrated_plates, open_24h,
  tags, note_zh, note_en, status, verified, owner_proof
) values
(
  'kwun-tong-iron', 'independent', '觀塘工廈鐵館 (KT Iron Lab)', 'KT Iron Lab (Kwun Tong)',
  'kowloon', '觀塘', '觀塘站 B2 出口 6 分鐘', 'Kwun Tong MTR Exit B2 (6 min)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'mong-kok-barbell', 'independent', '旺角健力基地 (MK Barbell Club)', 'MK Barbell Club (Mong Kok)',
  'kowloon', '旺角', '旺角站 E1 出口 4 分鐘', 'Mong Kok MTR Exit E1 (4 min)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'kwai-chung-strength', 'independent', '葵涌力量工場 (KC Strength Warehouse)', 'KC Strength Warehouse (Kwai Chung)',
  'new-territories', '葵涌', '葵興站 A 出口 8 分鐘', 'Kwai Hing MTR Exit A (8 min)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'chai-wan-iron', 'independent', '柴灣重鐵倉庫 (Eastside Powerhouse)', 'Eastside Powerhouse (Chai Wan)',
  'hk-island', '柴灣', '柴灣站 C 出口 5 分鐘', 'Chai Wan MTR Exit C (5 min)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-sheung-wan', 'snap', 'Snap Fitness（上環）', 'Snap Fitness (Sheung Wan)',
  'hk-island', '上環', '香港上環德輔道中199號無限極廣場2樓202號舖', 'Shop 202, 2/F, Infinitus Plaza, 199 Des Voeux Rd Central',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-central', 'snap', 'Snap Fitness（中環）', 'Snap Fitness (Central)',
  'hk-island', '中環', '中環皇后大道中16至18號新世界大廈二座13及15樓', '13/F & 15/F, Tower 2, New World Tower, 16-18 Queen''s Rd Central',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-wan-chai', 'snap', 'Snap Fitness（灣仔）', 'Snap Fitness (Wan Chai)',
  'hk-island', '灣仔', '香港灣仔杜老誌道5號2樓201-202號舖', 'Shop 201-202, 2/F, 5 Tonnochy Rd, Wan Chai',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-hku', 'snap', 'Snap Fitness（西環（香港大學站））', 'Snap Fitness (HKU (Sai Wan))',
  'hk-island', '西環', '香港西環皇后大道西511號地下至1樓', 'G/F-1/F, 511 Queen''s Rd West, Sai Wan',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-tin-hau', 'snap', 'Snap Fitness（天后）', 'Snap Fitness (Tin Hau)',
  'hk-island', '天后', '香港天后英皇道14號僑興大廈1樓', '1/F, Kiu Hing Mansion, 14 King''s Rd, Tin Hau',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-pok-fu-lam', 'snap', 'Snap Fitness（薄扶林）', 'Snap Fitness (Pok Fu Lam)',
  'hk-island', '薄扶林', '薄扶林置富南區廣場1樓102A舖', 'Shop 102A, 1/F, Chi Fu Landmark, Pok Fu Lam',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-north-point', 'snap', 'Snap Fitness（北角）', 'Snap Fitness (North Point)',
  'hk-island', '北角', '北角英皇道338號華懋交易廣場二期1樓', '1/F, Two Chinachem Exchange Square, 338 King''s Rd, North Point',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-quarry-bay', 'snap', 'Snap Fitness（鰂魚涌）', 'Snap Fitness (Quarry Bay)',
  'hk-island', '鰂魚涌', '香港鰂魚涌英皇道1001號17樓', '17/F, 1001 King''s Rd, Quarry Bay',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-sai-wan-ho', 'snap', 'Snap Fitness（西灣河）', 'Snap Fitness (Sai Wan Ho)',
  'hk-island', '西灣河', '香港西灣河筲箕灣道153號譽．東1樓5號舖', 'Shop 5, 1/F, i·UniQ Grand, 153 Shau Kei Wan Rd, Sai Wan Ho',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-chai-wan', 'snap', 'Snap Fitness（柴灣）', 'Snap Fitness (Chai Wan)',
  'hk-island', '柴灣', '香港柴灣利眾街34號寶源中心5樓', '5/F, TCL Centre, 34 Lee Chung St, Chai Wan',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-heng-fa-chuen', 'snap', 'Snap Fitness（杏花邨）', 'Snap Fitness (Heng Fa Chuen)',
  'hk-island', '杏花邨', '香港柴灣杏花邨盛泰道100號杏花新城', 'Paradise Mall, 100 Shing Tai Rd, Heng Fa Chuen',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-tst', 'snap', 'Snap Fitness（尖沙咀）', 'Snap Fitness (Tsim Sha Tsui)',
  'kowloon', '尖沙咀', '尖沙咀彌敦道27-33號良士大廈1樓', '1/F, Alpha House, 27-33 Nathan Rd, Tsim Sha Tsui',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-prince-edward', 'snap', 'Snap Fitness（太子）', 'Snap Fitness (Prince Edward)',
  'kowloon', '太子', '九龍太子彌敦道776-778號恆利商業大廈1樓', '1/F, Hanley House, 776-778 Nathan Rd, Prince Edward',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-hung-hom', 'snap', 'Snap Fitness（紅磡）', 'Snap Fitness (Hung Hom)',
  'kowloon', '紅磡', '香港紅磡機利士南路38號必嘉坊曦匯1樓1703號舖', 'Shop 1703, 1/F, Baker Circle, 38 Gillies Ave South, Hung Hom',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-ho-man-tin', 'snap', 'Snap Fitness（何文田）', 'Snap Fitness (Ho Man Tin)',
  'kowloon', '何文田', '何文田窩打老道61-63號松亭閣2樓', '2/F, Pine Manor, 61-63 Waterloo Rd, Ho Man Tin',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-to-kwa-wan', 'snap', 'Snap Fitness（土瓜灣）', 'Snap Fitness (To Kwa Wan)',
  'kowloon', '土瓜灣', '九龍土瓜灣北帝街38號DownTown 38 8號舖', 'Shop 8, DownTown 38, 38 Pak Tai St, To Kwa Wan',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-mei-foo', 'snap', 'Snap Fitness（美孚）', 'Snap Fitness (Mei Foo)',
  'kowloon', '美孚', '九龍美孚寶輪街1號曼克頓山曼坊商場1樓105C舖', 'Shop 105C, 1/F, Manhattan Mid-Town, 1 Po Lun St, Mei Foo',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-cheung-sha-wan', 'snap', 'Snap Fitness（長沙灣）', 'Snap Fitness (Cheung Sha Wan)',
  'kowloon', '長沙灣', '長沙灣青山道400號喜盈商場1樓', '1/F, Heya Delight Shopping Centre, 400 Castle Peak Rd',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-kowloon-bay', 'snap', 'Snap Fitness（九龍灣）', 'Snap Fitness (Kowloon Bay)',
  'kowloon', '九龍灣', '九龍九龍灣常悅道21號The Eastmark 9樓', '9/F, The Eastmark, 21 Sheung Yuet Rd, Kowloon Bay',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-san-po-kong', 'snap', 'Snap Fitness（新蒲崗）', 'Snap Fitness (San Po Kong)',
  'kowloon', '新蒲崗', '九龍新蒲崗八達街9號宏基中心二期7樓1-5室及8樓1室', '7/F & 8/F, Two Portside, 9 Pat Tat St, San Po Kong',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-kwun-tong', 'snap', 'Snap Fitness（觀塘）', 'Snap Fitness (Kwun Tong)',
  'kowloon', '觀塘', '九龍觀塘成業街10號電訊一代廣場10樓', '10/F, TG Place, 10 Shing Yip St, Kwun Tong',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-kwai-hing', 'snap', 'Snap Fitness（葵興）', 'Snap Fitness (Kwai Hing)',
  'new-territories', '葵興', '新界葵興興芳路166-174號新葵興廣場3樓12號舖', 'Shop 12, 3/F, Sun Kwai Hing Plaza, 166-174 Hing Fong Rd',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-tsuen-wan', 'snap', 'Snap Fitness（荃灣）', 'Snap Fitness (Tsuen Wan)',
  'new-territories', '荃灣', '香港荃灣川龍街88號聯薈3樓301-306室', 'Shop 301-306, 3/F, Laneway, 88 Chuen Lung St, Tsuen Wan',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-tsuen-wan-west', 'snap', 'Snap Fitness（荃灣西）', 'Snap Fitness (Tsuen Wan West)',
  'new-territories', '荃灣西', '香港新界荃灣青山公路620號麗城薈2期2樓218號舖', 'Shop 218, 2/F, Belvedere Square Phase 2, 620 Castle Peak Rd',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-tko', 'snap', 'Snap Fitness（將軍澳）', 'Snap Fitness (Tseung Kwan O)',
  'new-territories', '將軍澳', '將軍澳唐俊街23號Monterey Place 1樓1A號舖及地庫', 'B/F & Shop 1A, Monterey Place, 23 Tong Chun St, TKO',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-sha-tin', 'snap', 'Snap Fitness（沙田）', 'Snap Fitness (Sha Tin)',
  'new-territories', '沙田', '新界沙田瀝源街6號瀝源廣場1樓RB1號舖', 'Unit RB1, 1/F, Lek Yuen Plaza, 6 Lek Yuen St, Sha Tin',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-tai-po', 'snap', 'Snap Fitness（大埔）', 'Snap Fitness (Tai Po)',
  'new-territories', '大埔', '新界大埔大光里18號大運大廈1樓', '1/F, Tai Wan Building, 18 Tai Kwong Lane, Tai Po',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'snap-fanling', 'snap', 'Snap Fitness（粉嶺）', 'Snap Fitness (Fanling)',
  'new-territories', '粉嶺', '香港粉嶺置嘉里8號嘉福商場地下2號舖', 'Shop 2, G/F, Ka Fuk Shopping Centre, 8 Chi Ka Lane, Fanling',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-wan-chai', 'efx24', 'EFX24（灣仔（英皇集團中心））', 'EFX24 (Wan Chai (Emperor Group Centre))',
  'hk-island', '灣仔', '灣仔軒尼詩道288號英皇集團中心2樓', '2/F, Emperor Group Centre, 288 Hennessy Rd, Wan Chai',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-aberdeen', 'efx24', 'EFX24（香港仔（利港中心））', 'EFX24 (Aberdeen (Port Centre))',
  'hk-island', '香港仔', '香港仔成都道38號利港中心3樓302號鋪', 'Shop 302, 3/F, Port Centre, 38 Chengtu Rd, Aberdeen',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-siu-sai-wan', 'efx24', 'EFX24（小西灣（藍灣半島））', 'EFX24 (Siu Sai Wan (Island Resort Mall))',
  'hk-island', '小西灣', '小西灣道28號藍灣廣場1樓102A號舖', 'Shop 102A, 1/F, Island Resort Mall, 28 Siu Sai Wan Rd',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-kwun-tong', 'efx24', 'EFX24（觀塘（觀塘站））', 'EFX24 (Kwun Tong (OPC))',
  'kowloon', '觀塘', '觀塘道414號1亞太中心25樓全層', '25/F, One Pacific Centre, 414 Kwun Tong Rd',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-kowloon-bay', 'efx24', 'EFX24（九龍灣（德福廣場））', 'EFX24 (Kowloon Bay (Telford Plaza II))',
  'kowloon', '九龍灣', '九龍灣德福廣場2期7樓', '7/F, Telford Plaza II, Kowloon Bay',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-cheung-sha-wan', 'efx24', 'EFX24（長沙灣（長沙灣站））', 'EFX24 (Cheung Sha Wan (The Haddon))',
  'kowloon', '長沙灣', '長沙灣東京街28號瑜悦1樓及2樓全層', '1/F-2/F, 28 Tonkin St, Cheung Sha Wan',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-san-po-kong', 'efx24', 'EFX24（新蒲崗（鑽石山站））', 'EFX24 (San Po Kong (The Burrow))',
  'kowloon', '新蒲崗', '新蒲崗彩虹道212號The BURROW 10樓全層', '10/F, The Burrow, 212 Choi Hung Rd, San Po Kong',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-tai-kok-tsui', 'efx24', 'EFX24（大角咀（奧運站））', 'EFX24 (Tai Kok Tsui (Olympic))',
  'kowloon', '大角咀', '大角咀杉樹街23號利．晴坊23 一樓全層', '1/F, 23 Pine St, Tai Kok Tsui',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-fanling', 'efx24', 'EFX24（粉嶺（粉嶺站））', 'EFX24 (Fanling (Fanling Centre))',
  'new-territories', '粉嶺', '粉嶺新運路33號粉嶺中心地下1號舖', 'Shop 1, G/F, Fanling Centre, 33 San Wan Rd, Fanling',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-lohas-park', 'efx24', 'EFX24（將軍澳（康城站））', 'EFX24 (LOHAS Park (The LOHAS))',
  'new-territories', '將軍澳', '將軍澳日出康城商場康城4樓416號舖', 'Shop 416, 4/F, The LOHAS, Tseung Kwan O',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-sha-tin', 'efx24', 'EFX24（沙田（新城市廣場））', 'EFX24 (Sha Tin (New Town Plaza))',
  'new-territories', '沙田', '沙田新城市廣場一期LB07舖', 'Shop LB07, New Town Plaza Phase 1, Sha Tin',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-shek-mun', 'efx24', 'EFX24（石門（石門站））', 'EFX24 (Shek Mun (Enterprise Square))',
  'new-territories', '石門', '石門安麗街11號企業中心A座7樓', '7/F, Tower A, Enterprise Centre, 11 On Lai St, Shek Mun',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-sai-sha', 'efx24', 'EFX24（西沙（GO PARK））', 'EFX24 (Sai Sha (GO PARK))',
  'new-territories', '西沙', '西沙海映路9號GO PARK 105號舖', 'Shop 105, GO PARK, 9 Hoi Ying Rd, Sai Sha',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-ma-on-shan', 'efx24', 'EFX24（馬鞍山（新港城中心））', 'EFX24 (Ma On Shan (MOSTown))',
  'new-territories', '馬鞍山', '馬鞍山鞍祿街18號新港城中心4期地下G2舖', 'Shop G2, G/F, MOSTown Phase 4, 18 On Luk St, Ma On Shan',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-tai-wai', 'efx24', 'EFX24（大圍（圍方））', 'EFX24 (Tai Wai (The Wai))',
  'new-territories', '大圍', '大圍車公廟路18號圍方2樓201號舖', 'Shop 201, 2/F, The Wai, 18 Che Kung Miu Rd, Tai Wai',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-tuen-mun-plaza', 'efx24', 'EFX24（屯門（屯門市廣場））', 'EFX24 (Tuen Mun (tmtplaza))',
  'new-territories', '屯門', '屯門市廣場一期2樓2219號舖', 'Shop 2219, 2/F, tmtplaza Phase 1, Tuen Mun',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-tuen-mun-lung-mun', 'efx24', 'EFX24（屯門（龍門站））', 'EFX24 (Tuen Mun (The Esplanade))',
  'new-territories', '屯門', '屯門業旺路101號弦坊地下G01號舖', 'Shop G01, G/F, The Esplanade, 101 Yip Wong Rd, Tuen Mun',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-tsuen-wan', 'efx24', 'EFX24（荃灣（千色匯））', 'EFX24 (Tsuen Wan (KOLOUR))',
  'new-territories', '荃灣', '荃灣千色匯1期4樓4B舖', 'Shop 4B, 4/F, KOLOUR Tsuen Wan I',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'efx24-yuen-long', 'efx24', 'EFX24（元朗（YOHO MALL I））', 'EFX24 (Yuen Long (YOHO MALL I))',
  'new-territories', '元朗', '元朗YOHO Mall I 2樓2042A舖', 'Shop 2042A, 2/F, YOHO MALL I, Yuen Long',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'pure-lkf', 'pure', 'Pure Fitness（蘭桂坊加州大廈）', 'Pure Fitness (California Tower LKF)',
  'hk-island', '中環', '中環站 D2 出口 4 分鐘', 'Central MTR D2 (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'pure-ifc', 'pure', 'Pure Fitness（IFC Mall 國際金融中心）', 'Pure Fitness (IFC Mall)',
  'hk-island', '中環', '香港站 F 出口 2 分鐘', 'Hong Kong MTR F (2m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'pure-icbc', 'pure', 'Pure Fitness（花園道三號冠君大廈）', 'Pure Fitness (ICBC Tower)',
  'hk-island', '中環', '金鐘站 B 出口 5 分鐘', 'Admiralty MTR B (5m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'pure-soho', 'pure', 'Pure Fitness（荷李活道建業榮基中心）', 'Pure Fitness (Kinwick Centre Soho)',
  'hk-island', '中環', '中環站 D2 出口 6 分鐘', 'Central MTR D2 (6m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'pure-wanchai', 'pure', 'Pure Fitness（One Hennessy）', 'Pure Fitness (One Hennessy)',
  'hk-island', '灣仔', '灣仔站 B1 出口 4 分鐘', 'Wan Chai MTR B1 (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'pure-cwb', 'pure', 'Pure Fitness（利舞臺廣場）', 'Pure Fitness (Lee Theatre Plaza)',
  'hk-island', '銅鑼灣', '銅鑼灣站 A 出口 2 分鐘', 'Causeway Bay MTR A (2m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'pure-taikoo', 'pure', 'Pure Fitness（太古坊一座）', 'Pure Fitness (One Taikoo Place)',
  'hk-island', '鰂魚涌', '鰂魚涌站 A 出口 4 分鐘', 'Quarry Bay MTR A (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'pure-k11', 'pure', 'Pure Fitness（K11 MUSEA）', 'Pure Fitness (K11 MUSEA)',
  'kowloon', '尖沙咀', '尖東站 J 出口 2 分鐘', 'East TST MTR J (2m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'pure-lp', 'pure', 'Pure Fitness（朗豪坊辦公大樓）', 'Pure Fitness (Langham Place)',
  'kowloon', '旺角', '旺角站 C3 出口 2 分鐘', 'Mong Kok MTR C3 (2m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'pure-kt', 'pure', 'Pure Fitness（宏利廣場）', 'Pure Fitness (Manulife Place)',
  'kowloon', '觀塘', '觀塘站 B1 出口 5 分鐘', 'Kwun Tong MTR B1 (5m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'go24-onyx-c', 'go24', 'GO24 Fitness（ONYX 中環）', 'GO24 Fitness (ONYX Central)',
  'hk-island', '中環', '中環站 C 出口 3 分鐘', 'Central MTR C (3m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'go24-onyx-adm', 'go24', 'GO24 Fitness（ONYX 金鐘）', 'GO24 Fitness (ONYX Admiralty)',
  'hk-island', '金鐘', '金鐘站 C1 出口 4 分鐘', 'Admiralty MTR C1 (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'go24-onyx-wc', 'go24', 'GO24 Fitness（ONYX 灣仔）', 'GO24 Fitness (ONYX Wan Chai)',
  'hk-island', '灣仔', '灣仔站 A3 出口 4 分鐘', 'Wan Chai MTR A3 (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'go24-onyx-tp', 'go24', 'GO24 Fitness（ONYX 太古坊）', 'GO24 Fitness (ONYX Taikoo Place)',
  'hk-island', '太古坊', '鰂魚涌站 A 出口 5 分鐘', 'Quarry Bay MTR A (5m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'go24-ktown', 'go24', 'GO24 Fitness（堅尼地城旗艦店）', 'GO24 Fitness (Kennedy Town Flagship)',
  'hk-island', '堅尼地城', '堅尼地城站 B 出口 3 分鐘', 'Kennedy Town MTR B (3m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'go24-fh', 'go24', 'GO24 Fitness（炮台山分店）', 'GO24 Fitness (Fortress Hill)',
  'hk-island', '炮台山', '炮台山站 A 出口 3 分鐘', 'Fortress Hill MTR A (3m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'go24-np', 'go24', 'GO24 Fitness（北角分店）', 'GO24 Fitness (North Point)',
  'hk-island', '北角', '北角站 B1 出口 3 分鐘', 'North Point MTR B1 (3m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'go24-skw', 'go24', 'GO24 Fitness（筲箕灣分店）', 'GO24 Fitness (Shau Kei Wan)',
  'hk-island', '筲箕灣', '筲箕灣站 A3 出口 4 分鐘', 'Shau Kei Wan MTR A3 (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'go24-mk', 'go24', 'GO24 Fitness（旺角分店）', 'GO24 Fitness (Mong Kok)',
  'kowloon', '旺角', '旺角站 E2 出口 4 分鐘', 'Mong Kok MTR E2 (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'go24-lck', 'go24', 'GO24 Fitness（荔枝角分店）', 'GO24 Fitness (Lai Chi Kok)',
  'kowloon', '荔枝角', '荔枝角站 D2 出口 3 分鐘', 'Lai Chi Kok MTR D2 (3m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'go24-wts', 'go24', 'GO24 Fitness（黃大仙分店）', 'GO24 Fitness (Wong Tai Sin)',
  'kowloon', '黃大仙', '黃大仙站 D2 出口 4 分鐘', 'Wong Tai Sin MTR D2 (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'go24-tw', 'go24', 'GO24 Fitness（荃灣南豐中心分店）', 'GO24 Fitness (Tsuen Wan)',
  'new-territories', '荃灣', '荃灣站 A 出口 3 分鐘', 'Tsuen Wan MTR A (3m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'go24-yl', 'go24', 'GO24 Fitness（元朗分店）', 'GO24 Fitness (Yuen Long)',
  'new-territories', '元朗', '朗屏站 B2 出口 5 分鐘', 'Long Ping MTR B2 (5m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-cwb', 'anytime', 'Anytime Fitness（銅鑼灣分店）', 'Anytime Fitness (Causeway Bay)',
  'hk-island', '銅鑼灣', '銅鑼灣站 C 出口 4 分鐘', 'Causeway Bay MTR C (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-wc', 'anytime', 'Anytime Fitness（灣仔分店）', 'Anytime Fitness (Wan Chai)',
  'hk-island', '灣仔', '灣仔站 A3 出口 4 分鐘', 'Wan Chai MTR A3 (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-syp', 'anytime', 'Anytime Fitness（西營盤分店）', 'Anytime Fitness (Sai Ying Pun)',
  'hk-island', '西營盤', '西營盤站 B2 出口 3 分鐘', 'Sai Ying Pun MTR B2 (3m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-np', 'anytime', 'Anytime Fitness（北角分店）', 'Anytime Fitness (North Point)',
  'hk-island', '北角', '北角站 B4 出口 4 分鐘', 'North Point MTR B4 (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-tst', 'anytime', 'Anytime Fitness（尖沙咀分店）', 'Anytime Fitness (Tsim Sha Tsui)',
  'kowloon', '尖沙咀', '尖沙咀站 B2 出口 4 分鐘', 'TST MTR B2 (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-mk', 'anytime', 'Anytime Fitness（旺角分店）', 'Anytime Fitness (Mong Kok)',
  'kowloon', '旺角', '旺角站 D3 出口 4 分鐘', 'Mong Kok MTR D3 (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-lck', 'anytime', 'Anytime Fitness（荔枝角 D2 Place）', 'Anytime Fitness (Lai Chi Kok)',
  'kowloon', '荔枝角', '荔枝角站 D2 出口 2 分鐘', 'Lai Chi Kok MTR D2 (2m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-kt', 'anytime', 'Anytime Fitness（觀塘分店）', 'Anytime Fitness (Kwun Tong)',
  'kowloon', '觀塘', '觀塘站 B2 出口 5 分鐘', 'Kwun Tong MTR B2 (5m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-tko-pc', 'anytime', 'Anytime Fitness（將軍澳中心）', 'Anytime Fitness (Park Central TKO)',
  'new-territories', '將軍澳', '將軍澳站 B1 出口 3 分鐘', 'TKO MTR B1 (3m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-tko-kl', 'anytime', 'Anytime Fitness（景林商場）', 'Anytime Fitness (King Lam Po Lam)',
  'new-territories', '寶琳', '寶琳站 B1 出口 5 分鐘', 'Po Lam MTR B1 (5m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-kf', 'anytime', 'Anytime Fitness（恆景商場）', 'Anytime Fitness (Hang King Kwai Fong)',
  'new-territories', '葵芳', '葵芳站 C 出口 4 分鐘', 'Kwai Fong MTR C (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-kh', 'anytime', 'Anytime Fitness（Life@KCC）', 'Anytime Fitness (Life@KCC Kwai Hing)',
  'new-territories', '葵興', '葵興站 E 出口 3 分鐘', 'Kwai Hing MTR E (3m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-oy', 'anytime', 'Anytime Fitness（安蔭商場）', 'Anytime Fitness (On Yam Kwai Chung)',
  'new-territories', '葵涌', '大窩口站轉乘 8 分鐘', 'Near Kwai Chung',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-tw-p', 'anytime', 'Anytime Fitness（悅來坊 Panda Place）', 'Anytime Fitness (Panda Place Tsuen Wan)',
  'new-territories', '荃灣', '大窩口站 B 出口 5 分鐘', 'Tai Wo Hau MTR B (5m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-tw-hw', 'anytime', 'Anytime Fitness（享和街分店）', 'Anytime Fitness (Heung Wo St Tsuen Wan)',
  'new-territories', '荃灣', '荃灣站 A 出口 6 分鐘', 'Tsuen Wan MTR A (6m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-ty', 'anytime', 'Anytime Fitness（長發廣場）', 'Anytime Fitness (Cheung Fat Tsing Yi)',
  'new-territories', '青衣', '青衣站 A1 出口 6 分鐘', 'Tsing Yi MTR A1 (6m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-ft', 'anytime', 'Anytime Fitness（銀禧薈 Shatin Galleria）', 'Anytime Fitness (Fo Tan Galleria)',
  'new-territories', '火炭', '火炭站 C 出口 3 分鐘', 'Fo Tan MTR C (3m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-mos-yo', 'anytime', 'Anytime Fitness（耀安商場）', 'Anytime Fitness (Yiu On Ma On Shan)',
  'new-territories', '馬鞍山', '恆安站 C 出口 4 分鐘', 'Heng On MTR C (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-mos-ho', 'anytime', 'Anytime Fitness（恆安商場）', 'Anytime Fitness (Heng On Ma On Shan)',
  'new-territories', '馬鞍山', '恆安站 A 出口 3 分鐘', 'Heng On MTR A (3m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-tm-lk', 'anytime', 'Anytime Fitness（良景廣場）', 'Anytime Fitness (Leung King Tuen Mun)',
  'new-territories', '屯門', '良景輕鐵站 2 分鐘', 'Leung King LRT (2m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-tm-h', 'anytime', 'Anytime Fitness（H.A.N.D.S 愛定商場）', 'Anytime Fitness (H.A.N.D.S Tuen Mun)',
  'new-territories', '屯門', '安定輕鐵站 2 分鐘', 'On Ting LRT (2m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  'af-tsw', 'anytime', 'Anytime Fitness（嘉湖樂湖居）', 'Anytime Fitness (Kingswood TSW)',
  'new-territories', '天水圍', '銀座輕鐵站 4 分鐘', 'Ginza LRT (4m)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-1', '247', '24/7 Fitness（薄扶林）', '24/7 Fitness (薄扶林)',
  'hk-island', '薄扶林', '香港薄扶林道180號薄扶林花園商場A座地下D&E舖', '香港薄扶林道180號薄扶林花園商場A座地下D&E舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-2', '247', '24/7 Fitness（北角）', '24/7 Fitness (北角)',
  'hk-island', '北角', '香港七姊妹七姊妹道116-122號兆華大廈地下C鋪', '香港七姊妹七姊妹道116-122號兆華大廈地下C鋪',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-3', '247', '24/7 Fitness（北角第二分店）', '24/7 Fitness (北角第二分店)',
  'hk-island', '北角第二分店', '北角渣華道128號渣華商業中心1及2樓全層', '北角渣華道128號渣華商業中心1及2樓全層',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-4', '247', '24/7 Fitness（柴灣）', '24/7 Fitness (柴灣)',
  'hk-island', '柴灣', '香港柴灣利眾街24號東貿廣場10樓', '香港柴灣利眾街24號東貿廣場10樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-5', '247', '24/7 Fitness（柴灣第二分店）', '24/7 Fitness (柴灣第二分店)',
  'hk-island', '柴灣第二分店', '柴灣常安街77號發達中心21樓', '柴灣常安街77號發達中心21樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-6', '247', '24/7 Fitness（海怡半島）', '24/7 Fitness (海怡半島)',
  'hk-island', '海怡半島', '香港鴨脷洲海怡半島東翼商場2樓', '香港鴨脷洲海怡半島東翼商場2樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-7', '247', '24/7 Fitness（黃竹坑）', '24/7 Fitness (黃竹坑)',
  'hk-island', '黃竹坑', '香港黃竹坑香葉道11號THE SOUTHSIDE一樓139號舖', '香港黃竹坑香葉道11號THE SOUTHSIDE一樓139號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-8', '247', '24/7 Fitness（堅尼地城）', '24/7 Fitness (堅尼地城)',
  'hk-island', '堅尼地城', '香港堅尼地城吉席街2號海怡花園三座地下3B號舖', '香港堅尼地城吉席街2號海怡花園三座地下3B號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-9', '247', '24/7 Fitness（堅尼地城第二分店）', '24/7 Fitness (堅尼地城第二分店)',
  'hk-island', '堅尼地城第二分店', '香港堅尼地城卑路乍街116-122號聯康地下F舖及聯基、聯升大廈地下S及L鋪', '香港堅尼地城卑路乍街116-122號聯康地下F舖及聯基、聯升大廈地下S及L鋪',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-10', '247', '24/7 Fitness（金鐘）', '24/7 Fitness (金鐘)',
  'hk-island', '金鐘', '金鐘夏慤道16號遠東金融中心LG層A及B號舖', '金鐘夏慤道16號遠東金融中心LG層A及B號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-11', '247', '24/7 Fitness（鯉景灣）', '24/7 Fitness (鯉景灣)',
  'hk-island', '鯉景灣', '香港西灣河鯉景灣蘇豪東A期太康街55號GA26-31號舖', '香港西灣河鯉景灣蘇豪東A期太康街55號GA26-31號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-12', '247', '24/7 Fitness（跑馬地）', '24/7 Fitness (跑馬地)',
  'hk-island', '跑馬地', '跑馬地黃泥涌道43號地下', '跑馬地黃泥涌道43號地下',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-13', '247', '24/7 Fitness（炮台山）', '24/7 Fitness (炮台山)',
  'hk-island', '炮台山', '香港英皇道135-145號民眾大廈1/F全層', '香港英皇道135-145號民眾大廈1/F全層',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-14', '247', '24/7 Fitness（上環）', '24/7 Fitness (上環)',
  'hk-island', '上環', '上環文咸東街50號Strand 50一樓及二樓201-203', '上環文咸東街50號Strand 50一樓及二樓201-203',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-15', '247', '24/7 Fitness（上環第二分店）', '24/7 Fitness (上環第二分店)',
  'hk-island', '上環第二分店', '上環皇后大道西2-12號聯發商業中心2樓全層', '上環皇后大道西2-12號聯發商業中心2樓全層',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-16', '247', '24/7 Fitness（筲箕灣）', '24/7 Fitness (筲箕灣)',
  'hk-island', '筲箕灣', '筲箕灣南安街1-7號嘉裕大廈地下B部份地舖及一樓全層', '筲箕灣南安街1-7號嘉裕大廈地下B部份地舖及一樓全層',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-17', '247', '24/7 Fitness（太古）', '24/7 Fitness (太古)',
  'hk-island', '太古', '康怡廣場南座4樓6號舖', '康怡廣場南座4樓6號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-18', '247', '24/7 Fitness（天后）', '24/7 Fitness (天后)',
  'hk-island', '天后', '香港天后永興街19號地下及一樓', '香港天后永興街19號地下及一樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-19', '247', '24/7 Fitness（銅鑼灣）', '24/7 Fitness (銅鑼灣)',
  'hk-island', '銅鑼灣', '銅鑼灣告士打道280號世貿中心8樓全層', '銅鑼灣告士打道280號世貿中心8樓全層',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-20', '247', '24/7 Fitness（銅鑼灣第二分店）', '24/7 Fitness (銅鑼灣第二分店)',
  'hk-island', '銅鑼灣第二分店', '香港銅鑼灣糖街2-8號樂聲大廈1樓102號舖', '香港銅鑼灣糖街2-8號樂聲大廈1樓102號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-21', '247', '24/7 Fitness（銅鑼灣第三分店）', '24/7 Fitness (銅鑼灣第三分店)',
  'hk-island', '銅鑼灣第三分店', '香港銅鑼灣登龍街18號V-POINT 1/F全層', '香港銅鑼灣登龍街18號V-POINT 1/F全層',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-22', '247', '24/7 Fitness（灣仔）', '24/7 Fitness (灣仔)',
  'hk-island', '灣仔', '灣仔謝斐道130-146號建利大廈1樓', '灣仔謝斐道130-146號建利大廈1樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-23', '247', '24/7 Fitness（灣仔第二分店（預售））', '24/7 Fitness (灣仔第二分店（預售）)',
  'hk-island', '灣仔第二分店（預售）', '香港島灣仔道3號尚翹峰1座地下、1&2樓', '香港島灣仔道3號尚翹峰1座地下、1&2樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-24', '247', '24/7 Fitness（西環）', '24/7 Fitness (西環)',
  'hk-island', '西環', '香港西環皇后大道西409號怡景花園地下B舖', '香港西環皇后大道西409號怡景花園地下B舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-25', '247', '24/7 Fitness（西灣河）', '24/7 Fitness (西灣河)',
  'hk-island', '西灣河', '香港筲箕灣耀興道55號興東商場2樓203', '香港筲箕灣耀興道55號興東商場2樓203',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-26', '247', '24/7 Fitness（西營盤）', '24/7 Fitness (西營盤)',
  'hk-island', '西營盤', '香港西營盤高街46號楊華閣UG層', '香港西營盤高街46號楊華閣UG層',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-27', '247', '24/7 Fitness（香港仔）', '24/7 Fitness (香港仔)',
  'hk-island', '香港仔', '香港仔大道190號地下及一樓', '香港仔大道190號地下及一樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-28', '247', '24/7 Fitness（香港仔第二分店）', '24/7 Fitness (香港仔第二分店)',
  'hk-island', '香港仔第二分店', '香港香港仔中心第五期地下及1樓E號鋪', '香港香港仔中心第五期地下及1樓E號鋪',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-29', '247', '24/7 Fitness（香港仔第三分店）', '24/7 Fitness (香港仔第三分店)',
  'hk-island', '香港仔第三分店', '香港仔成都道26號大鴻輝(香港仔)中心3樓', '香港仔成都道26號大鴻輝(香港仔)中心3樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-30', '247', '24/7 Fitness（香港仔第四分店（田灣））', '24/7 Fitness (香港仔第四分店（田灣）)',
  'hk-island', '香港仔第四分店（田灣）', '香港仔田灣石排灣道33號漁映樓地下1號及2號舖', '香港仔田灣石排灣道33號漁映樓地下1號及2號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-31', '247', '24/7 Fitness（小西灣）', '24/7 Fitness (小西灣)',
  'hk-island', '小西灣', '香港小西灣道28號藍灣廣場G/F (G02, G03A, G03B, G03C)', '香港小西灣道28號藍灣廣場G/F (G02, G03A, G03B, G03C)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-32', '247', '24/7 Fitness（鴨脷洲）', '24/7 Fitness (鴨脷洲)',
  'hk-island', '鴨脷洲', '香港鴨脷洲利東邨道5號利東商場四樓315 & 316號舖', '香港鴨脷洲利東邨道5號利東商場四樓315 & 316號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-33', '247', '24/7 Fitness（鴨脷洲第二分店）', '24/7 Fitness (鴨脷洲第二分店)',
  'hk-island', '鴨脷洲第二分店', '鴨脷洲鴨脷洲橋道鴨脷洲邨322號地下西邨街市1-7，8-13號舖', '鴨脷洲鴨脷洲橋道鴨脷洲邨322號地下西邨街市1-7，8-13號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-34', '247', '24/7 Fitness（鰂魚涌）', '24/7 Fitness (鰂魚涌)',
  'hk-island', '鰂魚涌', '鰂魚涌華蘭路20號華蘭中心8樓801至803室', '鰂魚涌華蘭路20號華蘭中心8樓801至803室',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-35', '247', '24/7 Fitness（中環）', '24/7 Fitness (中環)',
  'hk-island', '中環', '香港中環堅道63-69號慧源閣地下及地下低層', '香港中環堅道63-69號慧源閣地下及地下低層',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-36', '247', '24/7 Fitness（中環第二分店）', '24/7 Fitness (中環第二分店)',
  'hk-island', '中環第二分店', '香港中環威靈頓街1號荊威廣場三樓全層', '香港中環威靈頓街1號荊威廣場三樓全層',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-37', '247', '24/7 Fitness（中環第三分店）', '24/7 Fitness (中環第三分店)',
  'hk-island', '中環第三分店', '中環皇后大道中16至18號新世界大廈一座27樓全層', '中環皇后大道中16至18號新世界大廈一座27樓全層',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-38', '247', '24/7 Fitness（安達臣分店）', '24/7 Fitness (安達臣分店)',
  'kowloon', '安達臣分店', '九龍觀塘安健道9號領達廣場1樓101-103號及123-124號舖', '九龍觀塘安健道9號領達廣場1樓101-103號及123-124號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-39', '247', '24/7 Fitness（寶達）', '24/7 Fitness (寶達)',
  'kowloon', '寶達', '九龍秀茂坪寶達邨B停車場地下1A及1B號舖位', '九龍秀茂坪寶達邨B停車場地下1A及1B號舖位',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-40', '247', '24/7 Fitness（慈雲山）', '24/7 Fitness (慈雲山)',
  'kowloon', '慈雲山', '慈雲山毓華里22號嘉喜大廈UG層', '慈雲山毓華里22號嘉喜大廈UG層',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-41', '247', '24/7 Fitness（大角咀）', '24/7 Fitness (大角咀)',
  'kowloon', '大角咀', '大角咀埃華街8號奧朗御峯一樓101號舖', '大角咀埃華街8號奧朗御峯一樓101號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-42', '247', '24/7 Fitness（大角咀第二分店）', '24/7 Fitness (大角咀第二分店)',
  'kowloon', '大角咀第二分店', '九龍大角咀福澤街38號曦岸地下G308-311&315號鋪', '九龍大角咀福澤街38號曦岸地下G308-311&315號鋪',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-43', '247', '24/7 Fitness（觀塘分店）', '24/7 Fitness (觀塘分店)',
  'kowloon', '觀塘分店', '九龍觀塘駿業街64號南益商業中心8樓', '九龍觀塘駿業街64號南益商業中心8樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-44', '247', '24/7 Fitness（觀塘第二分店）', '24/7 Fitness (觀塘第二分店)',
  'kowloon', '觀塘第二分店', '觀塘巧明街98號The ANGLE 8樓816號舖', '觀塘巧明街98號The ANGLE 8樓816號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-45', '247', '24/7 Fitness（觀塘第三分店）', '24/7 Fitness (觀塘第三分店)',
  'kowloon', '觀塘第三分店', '九龍觀塘成業街10號電訊一代廣場15樓D2-G舖', '九龍觀塘成業街10號電訊一代廣場15樓D2-G舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-46', '247', '24/7 Fitness（觀塘第四分店 (APM)）', '24/7 Fitness (觀塘第四分店 (APM))',
  'kowloon', '觀塘第四分店 (APM)', '九龍觀塘觀塘道418號APM創紀之城五期11樓L11-1號鋪', '九龍觀塘觀塘道418號APM創紀之城五期11樓L11-1號鋪',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-47', '247', '24/7 Fitness（海濱匯）', '24/7 Fitness (海濱匯)',
  'kowloon', '海濱匯', '香港觀塘海濱道77號2樓8-10舖', '香港觀塘海濱道77號2樓8-10舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-48', '247', '24/7 Fitness（何文田）', '24/7 Fitness (何文田)',
  'kowloon', '何文田', '九龍窩打老道67號B地下至2樓', '九龍窩打老道67號B地下至2樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-49', '247', '24/7 Fitness（紅磡）', '24/7 Fitness (紅磡)',
  'kowloon', '紅磡', '九龍紅磡蕪湖街111號蕪湖居地下及1樓', '九龍紅磡蕪湖街111號蕪湖居地下及1樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-50', '247', '24/7 Fitness（紅磡第二分店）', '24/7 Fitness (紅磡第二分店)',
  'kowloon', '紅磡第二分店', '九龍紅磡馬頭圍道68號曼翹一樓及二樓', '九龍紅磡馬頭圍道68號曼翹一樓及二樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-51', '247', '24/7 Fitness（黃大仙）', '24/7 Fitness (黃大仙)',
  'kowloon', '黃大仙', '九龍黃大仙龍翔道120號M2 Square四樓(前新光中心)', '九龍黃大仙龍翔道120號M2 Square四樓(前新光中心)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-52', '247', '24/7 Fitness（黃大仙第二分店）', '24/7 Fitness (黃大仙第二分店)',
  'kowloon', '黃大仙第二分店', '黃大仙鳳德邨鳳德商場302號店', '黃大仙鳳德邨鳳德商場302號店',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-53', '247', '24/7 Fitness（黃大仙第三分店 (現崇山商場)）', '24/7 Fitness (黃大仙第三分店 (現崇山商場))',
  'kowloon', '黃大仙第三分店 (現崇山商場)', '黃大仙睦鄰街8號現崇山商場地下G15, G22 & G23舖', '黃大仙睦鄰街8號現崇山商場地下G15, G22 & G23舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-54', '247', '24/7 Fitness（尖沙咀）', '24/7 Fitness (尖沙咀)',
  'kowloon', '尖沙咀', '尖沙咀亞士厘道29-39號九龍中心1樓A號舖', '尖沙咀亞士厘道29-39號九龍中心1樓A號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-55', '247', '24/7 Fitness（尖沙咀第二分店）', '24/7 Fitness (尖沙咀第二分店)',
  'kowloon', '尖沙咀第二分店', '九龍尖沙咀河內道18號K11二樓208號舖及223號舖', '九龍尖沙咀河內道18號K11二樓208號舖及223號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-56', '247', '24/7 Fitness（尖沙咀第三分店）', '24/7 Fitness (尖沙咀第三分店)',
  'kowloon', '尖沙咀第三分店', '九龍尖沙咀彌敦道118-130號美麗華廣場二期一樓172號舖及二樓277號舖', '九龍尖沙咀彌敦道118-130號美麗華廣場二期一樓172號舖及二樓277號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-57', '247', '24/7 Fitness（九龍灣）', '24/7 Fitness (九龍灣)',
  'kowloon', '九龍灣', '九龍灣牛頭角道55號利基大廈S座二樓', '九龍灣牛頭角道55號利基大廈S座二樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-58', '247', '24/7 Fitness（九龍城）', '24/7 Fitness (九龍城)',
  'kowloon', '九龍城', '九龍城福佬村道5-9號1/F', '九龍城福佬村道5-9號1/F',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-59', '247', '24/7 Fitness（九龍灣第二分店）', '24/7 Fitness (九龍灣第二分店)',
  'kowloon', '九龍灣第二分店', '牛頭角道77號淘大商場第二期二樓S8號舖', '牛頭角道77號淘大商場第二期二樓S8號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-60', '247', '24/7 Fitness（藍田）', '24/7 Fitness (藍田)',
  'kowloon', '藍田', '九龍觀塘藍田碧雲道223號德田廣場3樓305A, 305B & 305C舖', '九龍觀塘藍田碧雲道223號德田廣場3樓305A, 305B & 305C舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-61', '247', '24/7 Fitness（藍田第二分店）', '24/7 Fitness (藍田第二分店)',
  'kowloon', '藍田第二分店', '九龍觀塘藍田啟田商場2樓233及234號舖', '九龍觀塘藍田啟田商場2樓233及234號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-62', '247', '24/7 Fitness（樂富）', '24/7 Fitness (樂富)',
  'kowloon', '樂富', '樂富廣場B區3樓3209–3213號舖', '樂富廣場B區3樓3209–3213號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-63', '247', '24/7 Fitness（樂華）', '24/7 Fitness (樂華)',
  'kowloon', '樂華', '牛頭角振華道樂華商場地下121號商舖', '牛頭角振華道樂華商場地下121號商舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-64', '247', '24/7 Fitness（荔枝角）', '24/7 Fitness (荔枝角)',
  'kowloon', '荔枝角', '九龍荔枝角長順街15號D2 PLACE TWO 8樓B室', '九龍荔枝角長順街15號D2 PLACE TWO 8樓B室',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-65', '247', '24/7 Fitness（麗港城）', '24/7 Fitness (麗港城)',
  'kowloon', '麗港城', '九龍觀塘茶果嶺道93號麗港城3期城中薈地下1-2號舖', '九龍觀塘茶果嶺道93號麗港城3期城中薈地下1-2號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-66', '247', '24/7 Fitness（美孚）', '24/7 Fitness (美孚)',
  'kowloon', '美孚', '九龍荔枝角寶輪街9號5樓5A舖', '九龍荔枝角寶輪街9號5樓5A舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-67', '247', '24/7 Fitness（南昌）', '24/7 Fitness (南昌)',
  'kowloon', '南昌', '九龍荔盈街10號Soho West二樓202-203號舖', '九龍荔盈街10號Soho West二樓202-203號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-68', '247', '24/7 Fitness（啟德零售館）', '24/7 Fitness (啟德零售館)',
  'kowloon', '啟德零售館', '啟德零售館3, 3樓M3-304 - 306號舖', '啟德零售館3, 3樓M3-304 - 306號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-69', '247', '24/7 Fitness（深水埗）', '24/7 Fitness (深水埗)',
  'kowloon', '深水埗', '深水埗大埔道190-192號五聯大廈地下', '深水埗大埔道190-192號五聯大廈地下',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-70', '247', '24/7 Fitness（深水埗第二分店）', '24/7 Fitness (深水埗第二分店)',
  'kowloon', '深水埗第二分店', '九龍深水埗福華街188號海峯UG層', '九龍深水埗福華街188號海峯UG層',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-71', '247', '24/7 Fitness（深水埗第三分店）', '24/7 Fitness (深水埗第三分店)',
  'kowloon', '深水埗第三分店', '九龍長沙灣東京街29號睿峰商場2樓全層', '九龍長沙灣東京街29號睿峰商場2樓全層',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-72', '247', '24/7 Fitness（深水埗第四分店）', '24/7 Fitness (深水埗第四分店)',
  'kowloon', '深水埗第四分店', '九龍長沙灣海壇街268號連方II一樓R4, K及M舖', '九龍長沙灣海壇街268號連方II一樓R4, K及M舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-73', '247', '24/7 Fitness（順安（預售））', '24/7 Fitness (順安（預售）)',
  'kowloon', '順安（預售）', '九龍順安邨順安購物中心地下3號舖', '九龍順安邨順安購物中心地下3號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-74', '247', '24/7 Fitness（順利）', '24/7 Fitness (順利)',
  'kowloon', '順利', '九龍觀塘順利邨利康樓G14-G18號舖位', '九龍觀塘順利邨利康樓G14-G18號舖位',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-75', '247', '24/7 Fitness（太子）', '24/7 Fitness (太子)',
  'kowloon', '太子', '九龍太子彌敦道750號始創中心16/F 1-13室', '九龍太子彌敦道750號始創中心16/F 1-13室',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-76', '247', '24/7 Fitness（土瓜灣）', '24/7 Fitness (土瓜灣)',
  'kowloon', '土瓜灣', '九龍土瓜灣新山道20號地下及一樓', '九龍土瓜灣新山道20號地下及一樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-77', '247', '24/7 Fitness（土瓜灣第二分店）', '24/7 Fitness (土瓜灣第二分店)',
  'kowloon', '土瓜灣第二分店', '土瓜灣道78-80W號定安大廈26-27(80G, H)號舖及一樓C2室', '土瓜灣道78-80W號定安大廈26-27(80G, H)號舖及一樓C2室',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-78', '247', '24/7 Fitness（旺角）', '24/7 Fitness (旺角)',
  'kowloon', '旺角', '九龍旺角洗衣街39-55號金雞廣場7樓', '九龍旺角洗衣街39-55號金雞廣場7樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-79', '247', '24/7 Fitness（旺角第二分店）', '24/7 Fitness (旺角第二分店)',
  'kowloon', '旺角第二分店', '九龍旺角彌敦道610號荷李活商業中心6樓', '九龍旺角彌敦道610號荷李活商業中心6樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-80', '247', '24/7 Fitness（新蒲崗）', '24/7 Fitness (新蒲崗)',
  'kowloon', '新蒲崗', '九龍新蒲崗爵祿街33號Port 33 3樓02室', '九龍新蒲崗爵祿街33號Port 33 3樓02室',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-81', '247', '24/7 Fitness（新蒲崗第二分店）', '24/7 Fitness (新蒲崗第二分店)',
  'kowloon', '新蒲崗第二分店', '九龍新蒲崗大有街3號萬迪廣場10樓B-E舖', '九龍新蒲崗大有街3號萬迪廣場10樓B-E舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-82', '247', '24/7 Fitness（油麻地）', '24/7 Fitness (油麻地)',
  'kowloon', '油麻地', '九龍油麻地新填地街142-148號地下59A3及1樓', '九龍油麻地新填地街142-148號地下59A3及1樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-83', '247', '24/7 Fitness（油麻地第二分店）', '24/7 Fitness (油麻地第二分店)',
  'kowloon', '油麻地第二分店', '九龍油麻地彌敦道546號旺角大樓G/F及1/F Shop A&B', '九龍油麻地彌敦道546號旺角大樓G/F及1/F Shop A&B',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-84', '247', '24/7 Fitness（油塘）', '24/7 Fitness (油塘)',
  'kowloon', '油塘', '九龍油塘鯉魚門徑1號海傲灣1樓商舖', '九龍油塘鯉魚門徑1號海傲灣1樓商舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-85', '247', '24/7 Fitness（又一城）', '24/7 Fitness (又一城)',
  'kowloon', '又一城', '九龍九龍塘達之路80號又一城LG2層29號舖', '九龍九龍塘達之路80號又一城LG2層29號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-86', '247', '24/7 Fitness（長沙灣）', '24/7 Fitness (長沙灣)',
  'kowloon', '長沙灣', '九龍長沙灣青山道399號喜薈1樓2, 3, 5及6號舖', '九龍長沙灣青山道399號喜薈1樓2, 3, 5及6號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-87', '247', '24/7 Fitness（長沙灣第二分店）', '24/7 Fitness (長沙灣第二分店)',
  'kowloon', '長沙灣第二分店', '九龍長沙灣青山道468號One New York一樓商舖', '九龍長沙灣青山道468號One New York一樓商舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-88', '247', '24/7 Fitness（佐敦）', '24/7 Fitness (佐敦)',
  'kowloon', '佐敦', '九龍佐敦彌敦道238號一樓02單位', '九龍佐敦彌敦道238號一樓02單位',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-89', '247', '24/7 Fitness（佐敦第二分店）', '24/7 Fitness (佐敦第二分店)',
  'kowloon', '佐敦第二分店', '九龍佐敦彌敦道328號儉德大廈地庫', '九龍佐敦彌敦道328號儉德大廈地庫',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-90', '247', '24/7 Fitness（MegaBox）', '24/7 Fitness (MegaBox)',
  'kowloon', 'MegaBox', '九龍灣宏照道38號企業廣場5期MegaBox 13樓02舖', '九龍灣宏照道38號企業廣場5期MegaBox 13樓02舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-91', '247', '24/7 Fitness（大埔）', '24/7 Fitness (大埔)',
  'new-territories', '大埔', '大埔廣福道152-172號大埔商業中心14樓', '大埔廣福道152-172號大埔商業中心14樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-92', '247', '24/7 Fitness（大埔第二分店）', '24/7 Fitness (大埔第二分店)',
  'new-territories', '大埔第二分店', '大埔安埔路12號富善邨熟食檔地下2號舖', '大埔安埔路12號富善邨熟食檔地下2號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-93', '247', '24/7 Fitness（大埔第三分店）', '24/7 Fitness (大埔第三分店)',
  'new-territories', '大埔第三分店', '新界大埔汀角路10號大元邨泰民樓地下3-7號舖', '新界大埔汀角路10號大元邨泰民樓地下3-7號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-94', '247', '24/7 Fitness（大埔第四分店）', '24/7 Fitness (大埔第四分店)',
  'new-territories', '大埔第四分店', '大埔安泰路1號大埔廣場地下及1樓全層', '大埔安泰路1號大埔廣場地下及1樓全層',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-95', '247', '24/7 Fitness（大埔第五分店）', '24/7 Fitness (大埔第五分店)',
  'new-territories', '大埔第五分店', '大埔寶湖里3號超級城E區地下310-315號舖', '大埔寶湖里3號超級城E區地下310-315號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-96', '247', '24/7 Fitness（大圍）', '24/7 Fitness (大圍)',
  'new-territories', '大圍', '新界沙田大圍美田路28號珀玥一樓', '新界沙田大圍美田路28號珀玥一樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-97', '247', '24/7 Fitness（大圍第二分店）', '24/7 Fitness (大圍第二分店)',
  'new-territories', '大圍第二分店', '沙田大圍顯徑邨顯徑商場一樓201號舖', '沙田大圍顯徑邨顯徑商場一樓201號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-98', '247', '24/7 Fitness（大窩口）', '24/7 Fitness (大窩口)',
  'new-territories', '大窩口', '新界葵涌石頭街大窩口二期商場地下5號舖', '新界葵涌石頭街大窩口二期商場地下5號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-99', '247', '24/7 Fitness（粉嶺）', '24/7 Fitness (粉嶺)',
  'new-territories', '粉嶺', '新界粉嶺新運路38號祥華商場3樓L306 & L308號舖', '新界粉嶺新運路38號祥華商場3樓L306 & L308號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-100', '247', '24/7 Fitness（粉嶺第二分店）', '24/7 Fitness (粉嶺第二分店)',
  'new-territories', '粉嶺第二分店', '新界粉嶺名都商場L1 8-9號舖', '新界粉嶺名都商場L1 8-9號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-101', '247', '24/7 Fitness（粉嶺第三分店）', '24/7 Fitness (粉嶺第三分店)',
  'new-territories', '粉嶺第三分店', '新界粉嶺聯和墟逸峯廣場1樓120號舖', '新界粉嶺聯和墟逸峯廣場1樓120號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-102', '247', '24/7 Fitness（洪水橋）', '24/7 Fitness (洪水橋)',
  'new-territories', '洪水橋', '元朗洪水橋洪安里1號滙都地下B4–B9號舖', '元朗洪水橋洪安里1號滙都地下B4–B9號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-103', '247', '24/7 Fitness（火炭）', '24/7 Fitness (火炭)',
  'new-territories', '火炭', '新界火炭坳背灣街1號星凱‧堤岸二樓219-221號舖及228-230號舖', '新界火炭坳背灣街1號星凱‧堤岸二樓219-221號舖及228-230號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-104', '247', '24/7 Fitness（將軍澳）', '24/7 Fitness (將軍澳)',
  'new-territories', '將軍澳', '將軍澳唐賢街33號澳南海岸Capri Place 1樓119A, 120-123, 125-126號舖', '將軍澳唐賢街33號澳南海岸Capri Place 1樓119A, 120-123, 125-126號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-105', '247', '24/7 Fitness（將軍澳第二分店）', '24/7 Fitness (將軍澳第二分店)',
  'new-territories', '將軍澳第二分店', '新界將軍澳寶琳北路18號寶林商場3樓1B號舖', '新界將軍澳寶琳北路18號寶林商場3樓1B號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-106', '247', '24/7 Fitness（將軍澳第三分店）', '24/7 Fitness (將軍澳第三分店)',
  'new-territories', '將軍澳第三分店', '將軍澳新都城中心II期2樓2010號舖', '將軍澳新都城中心II期2樓2010號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-107', '247', '24/7 Fitness（將軍澳第四分店）', '24/7 Fitness (將軍澳第四分店)',
  'new-territories', '將軍澳第四分店', '將軍澳唐俊街21號翩匯坊地下19號鋪', '將軍澳唐俊街21號翩匯坊地下19號鋪',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-108', '247', '24/7 Fitness（將軍澳第五分店 (坑口)）', '24/7 Fitness (將軍澳第五分店 (坑口))',
  'new-territories', '將軍澳第五分店 (坑口)', '將軍澳常寧路2號TKO Gateway西翼2樓W201及202店', '將軍澳常寧路2號TKO Gateway西翼2樓W201及202店',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-109', '247', '24/7 Fitness（將軍澳第六分店 (尚德)）', '24/7 Fitness (將軍澳第六分店 (尚德))',
  'new-territories', '將軍澳第六分店 (尚德)', '將軍澳尚德廣場302至303號舖', '將軍澳尚德廣場302至303號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-110', '247', '24/7 Fitness（錦上路）', '24/7 Fitness (錦上路)',
  'new-territories', '錦上路', '元朗錦田吉慶圍236號盈匯坊M舖', '元朗錦田吉慶圍236號盈匯坊M舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-111', '247', '24/7 Fitness（科學園）', '24/7 Fitness (科學園)',
  'new-territories', '科學園', '新界香港科學園科技大道西10號10W大樓S045A', '新界香港科學園科技大道西10號10W大樓S045A',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-112', '247', '24/7 Fitness（葵芳）', '24/7 Fitness (葵芳)',
  'new-territories', '葵芳', '新界葵芳盛芳街40號寬德大廈一樓及二樓', '新界葵芳盛芳街40號寬德大廈一樓及二樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-113', '247', '24/7 Fitness（葵芳第二分店）', '24/7 Fitness (葵芳第二分店)',
  'new-territories', '葵芳第二分店', '葵涌興芳路223號新都會廣場6樓621號舖', '葵涌興芳路223號新都會廣場6樓621號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-114', '247', '24/7 Fitness（葵盛）', '24/7 Fitness (葵盛)',
  'new-territories', '葵盛', '新界葵盛東邨葵盛東商場一樓132舖', '新界葵盛東邨葵盛東商場一樓132舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-115', '247', '24/7 Fitness（葵涌）', '24/7 Fitness (葵涌)',
  'new-territories', '葵涌', '葵涌梨木道2號和記新邨地下9號舖', '葵涌梨木道2號和記新邨地下9號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-116', '247', '24/7 Fitness（葵涌第二分店）', '24/7 Fitness (葵涌第二分店)',
  'new-territories', '葵涌第二分店', '葵涌和宜合道122號新華銀行大廈1樓', '葵涌和宜合道122號新華銀行大廈1樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-117', '247', '24/7 Fitness（馬鞍山）', '24/7 Fitness (馬鞍山)',
  'new-territories', '馬鞍山', '馬鞍山沙安街23號利安商場地下1號舖', '馬鞍山沙安街23號利安商場地下1號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-118', '247', '24/7 Fitness（馬鞍山第二分店）', '24/7 Fitness (馬鞍山第二分店)',
  'new-territories', '馬鞍山第二分店', '馬鞍山迎濤灣廣場1/F 2號鋪', '馬鞍山迎濤灣廣場1/F 2號鋪',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-119', '247', '24/7 Fitness（馬鞍山第三分店）', '24/7 Fitness (馬鞍山第三分店)',
  'new-territories', '馬鞍山第三分店', '馬鞍山欣安邨欣安商場2期201號鋪', '馬鞍山欣安邨欣安商場2期201號鋪',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-120', '247', '24/7 Fitness（珀麗灣）', '24/7 Fitness (珀麗灣)',
  'new-territories', '珀麗灣', '馬灣珀麗灣珀麗路8號臨海廣場L2樓2號鋪', '馬灣珀麗灣珀麗路8號臨海廣場L2樓2號鋪',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-121', '247', '24/7 Fitness（青衣）', '24/7 Fitness (青衣)',
  'new-territories', '青衣', '新界青衣楓樹窩路10號青衣商場1樓4A舖', '新界青衣楓樹窩路10號青衣商場1樓4A舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-122', '247', '24/7 Fitness（青衣第二分店）', '24/7 Fitness (青衣第二分店)',
  'new-territories', '青衣第二分店', '新界青衣青敬路31-33號青衣城二樓210號舖', '新界青衣青敬路31-33號青衣城二樓210號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-123', '247', '24/7 Fitness（青衣第三分店）', '24/7 Fitness (青衣第三分店)',
  'new-territories', '青衣第三分店', '新界青衣牙鷹洲街8號灝景灣商場三樓3及3A舖', '新界青衣牙鷹洲街8號灝景灣商場三樓3及3A舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-124', '247', '24/7 Fitness（荃灣第二分店）', '24/7 Fitness (荃灣第二分店)',
  'new-territories', '荃灣第二分店', '新界荃灣青山公路15-23號荃灣花園1低層地下31-33, 78-80, 84-87號舖', '新界荃灣青山公路15-23號荃灣花園1低層地下31-33, 78-80, 84-87號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-125', '247', '24/7 Fitness（荃灣第三分店）', '24/7 Fitness (荃灣第三分店)',
  'new-territories', '荃灣第三分店', '新界荃灣青山公路荃灣段644-654號翠濤閣商場二樓3號舖', '新界荃灣青山公路荃灣段644-654號翠濤閣商場二樓3號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-126', '247', '24/7 Fitness（荃灣第四分店）', '24/7 Fitness (荃灣第四分店)',
  'new-territories', '荃灣第四分店', '荃灣楊屋道8號如心廣場1期地下G01B及M01舖', '荃灣楊屋道8號如心廣場1期地下G01B及M01舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-127', '247', '24/7 Fitness（荃灣第五分店）', '24/7 Fitness (荃灣第五分店)',
  'new-territories', '荃灣第五分店', '荃灣青山公路荃灣段210號富華中心3樓A室', '荃灣青山公路荃灣段210號富華中心3樓A室',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-128', '247', '24/7 Fitness（荃灣第六分店）', '24/7 Fitness (荃灣第六分店)',
  'new-territories', '荃灣第六分店', '荃灣眾安街55號大鴻輝(荃灣)中心3樓', '荃灣眾安街55號大鴻輝(荃灣)中心3樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-129', '247', '24/7 Fitness（荃灣第七分店）', '24/7 Fitness (荃灣第七分店)',
  'new-territories', '荃灣第七分店', '荃灣青山公路荃灣段398號愉景新城3樓3012號舖', '荃灣青山公路荃灣段398號愉景新城3樓3012號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-130', '247', '24/7 Fitness（沙田）', '24/7 Fitness (沙田)',
  'new-territories', '沙田', '沙田瀝源街7號沙田娛樂城地下B & C舖', '沙田瀝源街7號沙田娛樂城地下B & C舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-131', '247', '24/7 Fitness（沙田第二分店）', '24/7 Fitness (沙田第二分店)',
  'new-territories', '沙田第二分店', '沙田大涌橋路20-30號河畔花園一樓33號舖', '沙田大涌橋路20-30號河畔花園一樓33號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-132', '247', '24/7 Fitness（沙田第三分店）', '24/7 Fitness (沙田第三分店)',
  'new-territories', '沙田第三分店', '新界沙田大涌橋路富豪花園商場地下3, 15, 15A, 17, 19, 21, 23號舖', '新界沙田大涌橋路富豪花園商場地下3, 15, 15A, 17, 19, 21, 23號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-133', '247', '24/7 Fitness（上水）', '24/7 Fitness (上水)',
  'new-territories', '上水', '新界上水天平邨天平商場地下123A號舖', '新界上水天平邨天平商場地下123A號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-134', '247', '24/7 Fitness（上水第二分店）', '24/7 Fitness (上水第二分店)',
  'new-territories', '上水第二分店', '新界上水彩園村彩園商場4樓402A & 402B號舖', '新界上水彩園村彩園商場4樓402A & 402B號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-135', '247', '24/7 Fitness（上水第三分店）', '24/7 Fitness (上水第三分店)',
  'new-territories', '上水第三分店', '上水彩發街2號上水廣場二期6樓606B-609號舖', '上水彩發街2號上水廣場二期6樓606B-609號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-136', '247', '24/7 Fitness（深井）', '24/7 Fitness (深井)',
  'new-territories', '深井', '新界深井青山公路深井段33號碧堤坊3樓10A號鋪', '新界深井青山公路深井段33號碧堤坊3樓10A號鋪',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-137', '247', '24/7 Fitness（石門）', '24/7 Fitness (石門)',
  'new-territories', '石門', '沙田石門企業中心A座11樓', '沙田石門企業中心A座11樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-138', '247', '24/7 Fitness（太和）', '24/7 Fitness (太和)',
  'new-territories', '太和', '大埔太和邨愛和樓3樓308-312號舖', '大埔太和邨愛和樓3樓308-312號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-139', '247', '24/7 Fitness（天水圍）', '24/7 Fitness (天水圍)',
  'new-territories', '天水圍', '天水圍天耀廣場LG18-21號', '天水圍天耀廣場LG18-21號',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-140', '247', '24/7 Fitness（天水圍第二分店）', '24/7 Fitness (天水圍第二分店)',
  'new-territories', '天水圍第二分店', '天水圍天瑞路71-77號天澤商場1/F 113F號舖', '天水圍天瑞路71-77號天澤商場1/F 113F號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-141', '247', '24/7 Fitness（天水圍第三分店）', '24/7 Fitness (天水圍第三分店)',
  'new-territories', '天水圍第三分店', '天水圍天恩路12-18號嘉湖第二期2樓219B號舖', '天水圍天恩路12-18號嘉湖第二期2樓219B號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-142', '247', '24/7 Fitness（天水圍第四分店）', '24/7 Fitness (天水圍第四分店)',
  'new-territories', '天水圍第四分店', '天水圍天瑞路8號翠湖居地下(惠康旁)', '天水圍天瑞路8號翠湖居地下(惠康旁)',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-143', '247', '24/7 Fitness（屯門）', '24/7 Fitness (屯門)',
  'new-territories', '屯門', '屯門良德街8號珀御1樓103號及105號舖', '屯門良德街8號珀御1樓103號及105號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-144', '247', '24/7 Fitness（屯門第二分店）', '24/7 Fitness (屯門第二分店)',
  'new-territories', '屯門第二分店', '新界屯門友愛路H.A.N.D.S Zone S 2樓S223–S224', '新界屯門友愛路H.A.N.D.S Zone S 2樓S223–S224',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-145', '247', '24/7 Fitness（屯門第三分店）', '24/7 Fitness (屯門第三分店)',
  'new-territories', '屯門第三分店', '新界屯門鄉事會路88號天生樓1/F全層', '新界屯門鄉事會路88號天生樓1/F全層',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-146', '247', '24/7 Fitness（屯門第四分店）', '24/7 Fitness (屯門第四分店)',
  'new-territories', '屯門第四分店', '屯門龍門路55-65號新屯門中心2樓81-95號舖', '屯門龍門路55-65號新屯門中心2樓81-95號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-147', '247', '24/7 Fitness（屯門第五分店 (大興花園)）', '24/7 Fitness (屯門第五分店 (大興花園))',
  'new-territories', '屯門第五分店 (大興花園)', '屯門大興花園二期商場一樓', '屯門大興花園二期商場一樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-148', '247', '24/7 Fitness（西貢）', '24/7 Fitness (西貢)',
  'new-territories', '西貢', '西貢翠塘路1A號壹同4樓402舖', '西貢翠塘路1A號壹同4樓402舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-149', '247', '24/7 Fitness（西貢第二分店）', '24/7 Fitness (西貢第二分店)',
  'new-territories', '西貢第二分店', '新界西貢福民路西貢苑15-16, 18-20, 28及30號舖', '新界西貢福民路西貢苑15-16, 18-20, 28及30號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-150', '247', '24/7 Fitness（元朗）', '24/7 Fitness (元朗)',
  'new-territories', '元朗', '新界元朗安寧路59A號寶豐樓地下3號舖至二樓', '新界元朗安寧路59A號寶豐樓地下3號舖至二樓',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-151', '247', '24/7 Fitness（元朗第二分店）', '24/7 Fitness (元朗第二分店)',
  'new-territories', '元朗第二分店', '新界元朗鳳攸南街9號好順利大廈2座1樓1至3號舖', '新界元朗鳳攸南街9號好順利大廈2座1樓1至3號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-152', '247', '24/7 Fitness（元朗第三分店）', '24/7 Fitness (元朗第三分店)',
  'new-territories', '元朗第三分店', '新界元朗馬田路80號御庭居地下5號鋪', '新界元朗馬田路80號御庭居地下5號鋪',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-153', '247', '24/7 Fitness（元朗第四分店）', '24/7 Fitness (元朗第四分店)',
  'new-territories', '元朗第四分店', '新界元朗西菁街10號好順泰大廈1樓1A號舖', '新界元朗西菁街10號好順泰大廈1樓1A號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-154', '247', '24/7 Fitness（元朗第五分店 (加州花園)）', '24/7 Fitness (元朗第五分店 (加州花園))',
  'new-territories', '元朗第五分店 (加州花園)', '元朗和生圍加州花園商場1樓129號舖', '元朗和生圍加州花園商場1樓129號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-155', '247', '24/7 Fitness（東涌）', '24/7 Fitness (東涌)',
  'islands', '東涌', '香港大嶼山逸東商場一樓102舖', '香港大嶼山逸東商場一樓102舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-156', '247', '24/7 Fitness（東涌第二分店）', '24/7 Fitness (東涌第二分店)',
  'islands', '東涌第二分店', '東堤灣畔地下19-21號舖', '東堤灣畔地下19-21號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-157', '247', '24/7 Fitness（東涌第三分店）', '24/7 Fitness (東涌第三分店)',
  'islands', '東涌第三分店', '東涌迎康街6號東環商場1樓101-104號舖', '東涌迎康街6號東環商場1樓101-104號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-158', '247', '24/7 Fitness（東涌第四分店（預售））', '24/7 Fitness (東涌第四分店（預售）)',
  'islands', '東涌第四分店（預售）', '香港東涌迎康街1號昇薈商場1樓1A號舖', '香港東涌迎康街1號昇薈商場1樓1A號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-159', '247', '24/7 Fitness（愉景灣）', '24/7 Fitness (愉景灣)',
  'islands', '愉景灣', '香港大嶼山愉景灣愉景廣場C座1樓110號舖', '香港大嶼山愉景灣愉景廣場C座1樓110號舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
),
(
  '247-hk-160', '247', '24/7 Fitness（長洲）', '24/7 Fitness (長洲)',
  'islands', '長洲', '長洲大新海傍路95-97號1樓至3樓地下入口舖', '長洲大新海傍路95-97號1樓至3樓地下入口舖',
  0, 0, false, false, false, false,
  ARRAY[]::text[], '', '',
  'approved', false, ''
)
on conflict (id) do update set
  drop_in_hkd = case when public.gyms.verified then public.gyms.drop_in_hkd else 0 end,
  monthly_hkd = case when public.gyms.verified then public.gyms.monthly_hkd else 0 end,
  chalk_ok = case when public.gyms.verified then public.gyms.chalk_ok else false end,
  combo_rack = case when public.gyms.verified then public.gyms.combo_rack else false end,
  calibrated_plates = case when public.gyms.verified then public.gyms.calibrated_plates else false end,
  open_24h = case when public.gyms.verified then public.gyms.open_24h else false end,
  tags = case when public.gyms.verified then public.gyms.tags else ARRAY[]::text[] end,
  note_zh = case when public.gyms.verified then public.gyms.note_zh else '' end,
  note_en = case when public.gyms.verified then public.gyms.note_en else '' end,
  verified = case when public.gyms.submitted_by is not null then public.gyms.verified else false end;
