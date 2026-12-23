'use strict';
/* 74 Score server — zero dependencies, Node >=18 (global fetch).
   Server-side fetching + caching so every visitor gets moment-by-moment
   scores from one shared cache, refreshed every 30s for live data.
   Sources (legitimate free public): ESPN public scoreboard/summary APIs,
   TheSportsDB (Egyptian league), official FPL API, Arabic RSS feeds.
   No scraping of Sofascore, no betting, no invented data. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = process.env.PORT || 3000;
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; 74Score/1.0)', Accept: 'application/json,text/plain,*/*' };

/* ---------------- leagues: famous first ---------------- */
const LEAGUES = [
  { code: 'egy.1', ar: 'الدوري المصري الممتاز', country: 'مصر', region: 'مصر', famous: 1, channel: 'أون سبورت', tsdb: '4829' },
  { code: 'eng.1', ar: 'الدوري الإنجليزي الممتاز', country: 'إنجلترا', region: 'أوروبا', famous: 1, channel: 'beIN SPORTS' },
  { code: 'esp.1', ar: 'الدوري الإسباني', country: 'إسبانيا', region: 'أوروبا', famous: 1, channel: 'beIN SPORTS' },
  { code: 'uefa.champions', ar: 'دوري أبطال أوروبا', country: 'أوروبا', region: 'أوروبا', famous: 1, channel: 'beIN SPORTS' },
  { code: 'ita.1', ar: 'الدوري الإيطالي', country: 'إيطاليا', region: 'أوروبا', famous: 1, channel: 'AD Sports / beIN SPORTS' },
  { code: 'ger.1', ar: 'الدوري الألماني', country: 'ألمانيا', region: 'أوروبا', famous: 1, channel: 'beIN SPORTS' },
  { code: 'fra.1', ar: 'الدوري الفرنسي', country: 'فرنسا', region: 'أوروبا', famous: 1, channel: 'beIN SPORTS' },
  { code: 'caf.champions', ar: 'دوري أبطال أفريقيا', country: 'أفريقيا', region: 'أفريقيا', famous: 1, channel: 'beIN SPORTS' },
  { code: 'ksa.1', ar: 'الدوري السعودي', country: 'السعودية', region: 'آسيا', famous: 1, channel: 'SSC / ثمانية' },
  { code: 'uefa.europa', ar: 'الدوري الأوروبي', country: 'أوروبا', region: 'أوروبا', famous: 1, channel: 'beIN SPORTS' },
  { code: 'caf.nations', ar: 'كأس أمم أفريقيا', country: 'أفريقيا', region: 'أفريقيا', famous: 1, channel: 'beIN SPORTS' },
  { code: 'caf.confed', ar: 'كأس الكونفدرالية الأفريقية', country: 'أفريقيا', region: 'أفريقيا', famous: 1, channel: 'beIN SPORTS' },
  { code: 'uefa.europa.conf', ar: 'دوري المؤتمر الأوروبي', country: 'أوروبا', region: 'أوروبا', channel: 'beIN SPORTS' },
  { code: 'afc.champions', ar: 'دوري أبطال آسيا', country: 'آسيا', region: 'آسيا', channel: 'beIN SPORTS / SSC' },
  { code: 'eng.2', ar: 'تشامبيونشيب إنجلترا', country: 'إنجلترا', region: 'أوروبا' },
  { code: 'ned.1', ar: 'الدوري الهولندي', country: 'هولندا', region: 'أوروبا' },
  { code: 'por.1', ar: 'الدوري البرتغالي', country: 'البرتغال', region: 'أوروبا' },
  { code: 'tur.1', ar: 'الدوري التركي', country: 'تركيا', region: 'أوروبا' },
  { code: 'sco.1', ar: 'الدوري الاسكتلندي', country: 'اسكتلندا', region: 'أوروبا' },
  { code: 'bel.1', ar: 'الدوري البلجيكي', country: 'بلجيكا', region: 'أوروبا' },
  { code: 'esp.2', ar: 'الدرجة الثانية الإسبانية', country: 'إسبانيا', region: 'أوروبا' },
  { code: 'ita.2', ar: 'الدرجة الثانية الإيطالية', country: 'إيطاليا', region: 'أوروبا' },
  { code: 'ger.2', ar: 'الدرجة الثانية الألمانية', country: 'ألمانيا', region: 'أوروبا' },
  { code: 'fra.2', ar: 'الدرجة الثانية الفرنسية', country: 'فرنسا', region: 'أوروبا' },
  { code: 'usa.1', ar: 'الدوري الأمريكي', country: 'أمريكا', region: 'أمريكا الشمالية' },
  { code: 'mex.1', ar: 'الدوري المكسيكي', country: 'المكسيك', region: 'أمريكا الشمالية' },
  { code: 'bra.1', ar: 'الدوري البرازيلي', country: 'البرازيل', region: 'أمريكا الجنوبية' },
  { code: 'arg.1', ar: 'الدوري الأرجنتيني', country: 'الأرجنتين', region: 'أمريكا الجنوبية' },
  { code: 'rsa.1', ar: 'الدوري الجنوب أفريقي', country: 'جنوب أفريقيا', region: 'أفريقيا' },
  { code: 'jpn.1', ar: 'الدوري الياباني', country: 'اليابان', region: 'آسيا' },
  { code: 'aus.1', ar: 'الدوري الأسترالي', country: 'أستراليا', region: 'أستراليا' },
  { code: 'fifa.world', ar: 'كأس العالم', country: 'العالم', region: 'العالم', channel: 'beIN SPORTS' },
];
const leagueByCode = Object.fromEntries(LEAGUES.map(l => [l.code, l]));

/* 42 sports strip (رياضة التنس exact label) */
const SPORTS = ['كرة القدم','رياضة التنس','كرة السلة','كرة اليد','الكرة الطائرة','كرة القدم الأمريكية','البيسبول','هوكي الجليد','الرغبي','الكريكت','الجولف','الفنون القتالية','السنوكر','السهام','الشطرنج','ألعاب القوى','الدراجات','فورمولا 1','سباقات الدراجات النارية','التزلج','الرياضات الإلكترونية','تنس الطاولة','الريشة الطائرة','الجمباز','رفع الأثقال','التسلق','الرماية','الفروسية','الملاكمة','البادل','الاسكواش','السباحة','المصارعة','الجودو','التايكوندو','الكاراتيه','المبارزة','التجديف','الإبحار','ركوب الأمواج','كرة الصالات','الكرة الشاطئية'];
/* ESPN endpoints for other sports that have a free public scoreboard */
const OTHER_SPORTS = {
  'رياضة التنس': 'tennis/atp', 'كرة السلة': 'basketball/nba', 'كرة القدم الأمريكية': 'football/nfl',
  'البيسبول': 'baseball/mlb', 'هوكي الجليد': 'hockey/nhl', 'الجولف': 'golf/pga',
  'الفنون القتالية': 'mma/ufc', 'الكريكت': null, 'فورمولا 1': 'racing/f1',
};

/* ---------------- Arabic names ---------------- */
const TEAM_AR = {
  'Arsenal':'أرسنال','Manchester United':'مانشستر يونايتد','Manchester City':'مانشستر سيتي','Liverpool':'ليفربول','Chelsea':'تشيلسي','Tottenham Hotspur':'توتنهام','Newcastle United':'نيوكاسل','Aston Villa':'أستون فيلا','Brighton & Hove Albion':'برايتون','West Ham United':'وست هام','Everton':'إيفرتون','Crystal Palace':'كريستال بالاس','Fulham':'فولهام','Wolverhampton Wanderers':'ولفرهامبتون','Nottingham Forest':'نوتينغهام فورست','Brentford':'برينتفورد','Bournemouth':'بورنموث','Sunderland':'سندرلاند','Leeds United':'ليدز يونايتد','Burnley':'بيرنلي','Ipswich Town':'إيبسويتش تاون',
  'Real Madrid':'ريال مدريد','Barcelona':'برشلونة','Atlético Madrid':'أتلتيكو مدريد','Atletico Madrid':'أتلتيكو مدريد','Sevilla':'إشبيلية','Valencia':'فالنسيا','Villarreal':'فياريال','Real Sociedad':'ريال سوسيداد','Real Betis':'ريال بيتيس','Athletic Club':'أتلتيك بيلباو','Girona':'جيرونا','Celta Vigo':'سيلتا فيغو','Rayo Vallecano':'رايو فايكانو','Mallorca':'مايوركا','Osasuna':'أوساسونا','Getafe':'خيتافي','Espanyol':'إسبانيول','Alavés':'ألافيس','Levante':'ليفانتي','Elche':'إلتشي','Real Oviedo':'ريال أوفييدو',
  'Inter Milan':'إنتر ميلان','AC Milan':'ميلان','Juventus':'يوفنتوس','Napoli':'نابولي','Roma':'روما','Lazio':'لاتسيو','Atalanta':'أتالانتا','Bologna':'بولونيا','Fiorentina':'فيورنتينا','Torino':'تورينو','Udinese':'أودينيزي','Como':'كومو','Cagliari':'كالياري','Genoa':'جنوى','Parma':'بارما','Lecce':'ليتشي','Verona':'فيرونا','Sassuolo':'ساسولو','Cremonese':'كريمونيزي','Pisa':'بيزا',
  'Bayern Munich':'بايرن ميونخ','Borussia Dortmund':'بوروسيا دورتموند','RB Leipzig':'لايبزيغ','Bayer Leverkusen':'باير ليفركوزن','VfB Stuttgart':'شتوتغارت','Eintracht Frankfurt':'آينتراخت فرانكفورت','SC Freiburg':'فرايبورغ','TSG Hoffenheim':'هوفنهايم','Union Berlin':'يونيون برلين','Borussia Mönchengladbach':'بوروسيا مونشنغلادباخ','VfL Wolfsburg':'فولفسبورغ','Mainz':'ماينز','Werder Bremen':'فيردر بريمن','FC Augsburg':'أوغسبورغ','Hamburger SV':'هامبورغ','FC Köln':'كولن','FC St. Pauli':'سانت باولي','1. FC Heidenheim':'هايدنهايم',
  'Paris Saint-Germain':'باريس سان جيرمان','Marseille':'مارسيليا','Monaco':'موناكو','Lille':'ليل','Lyon':'ليون','Nice':'نيس','Lens':'لانس','Rennes':'رين','Strasbourg':'ستراسبورغ','Toulouse':'تولوز','Nantes':'نانت','Lorient':'لوريان','Brest':'بريست','Angers':'أنجيه','Auxerre':'أوكسير','Le Havre':'لوهافر','Metz':'ميتز','Paris FC':'باريس',
  'Al Ahly':'الأهلي','Zamalek':'الزمالك','Pyramids':'بيراميدز','Al Masry':'المصري','Ismaily':'الإسماعيلي','ENPPI':'إنبي','Ceramica Cleopatra':'سيراميكا كليوباترا','National Bank of Egypt':'البنك الأهلي','ZED':'زد','Modern Sport':'مودرن سبورت','Pharco':'فاركو','Smouha':'سموحة','Tala\'ea El Gaish':'طلائع الجيش','Wadi Degla':'وادي دجلة','Abou Qir Fertilizers':'أبو قير للأسمدة','El Gouna':'الجونة','Ghazl El Mahalla':'غزل المحلة','Petrojet':'بتروجيت','Haras El Hodoud':'حرس الحدود','Kahraba Ismailia':'كهرباء الإسماعيلية',
  'Raja Casablanca':'الرجاء','Wydad Casablanca':'الوداد','Espérance de Tunis':'الترجي','Mamelodi Sundowns':'صن داونز','Orlando Pirates':'أورلاندو بايرتس','Al Hilal':'الهلال','Al Nassr':'النصر','Al Ittihad':'الاتحاد','Al Ahli Saudi':'الأهلي السعودي','Al-Qadsiah':'القادسية','Al Shabab':'الشباب','Al Ettifaq':'الاتفاق','Al Taawoun':'التعاون','Al Fayha':'الفيحاء','Al Riyadh':'الرياض','Damac':'ضمك','Al Khaleej':'الخليج','Al Fateh':'الفتح','Al Hazem':'الحزم','Al Okhdood':'الأخدود','Neom':'نيوم','Al Najma':'النجمة',
  'Man City':'مانشستر سيتي','Man Utd':'مانشستر يونايتد','Spurs':'توتنهام','Brighton':'برايتون','Newcastle':'نيوكاسل','Nott\'m Forest':'نوتينغهام فورست','Wolves':'ولفرهامبتون','Ajax':'أياكس','Union Berlin':'يونيون برلين','FC Schalke 04':'شالكه','NEC Nijmegen':'نايميخن','ADO Den Haag':'أدو دن هاغ','FC Twente':'تفينتي','Feyenoord Rotterdam':'فينورد','SC Cambuur':'كامبور','FC Groningen':'غرونينغن','Málaga':'مالاغا','Venezia':'فينيزيا','Monza':'مونزا','Raja Casablanca':'الرجاء','CS Sfaxien':'النادي الصفاقسي','Black Bulls':'بلاك بولز','Real Bamako':'ريال باماكو','PSV Eindhoven':'آيندهوفن','Feyenoord':'فينورد','Benfica':'بنفيكا','FC Porto':'بورتو','Sporting CP':'سبورتينغ لشبونة','Galatasaray':'غلطة سراي','Fenerbahçe':'فنربخشة','Besiktas':'بشكتاش','Celtic':'سيلتيك','Rangers':'رينجرز',
};
const PLAYER_AR = {
  'Mohamed Salah':'صلاح','Erling Haaland':'هالاند','Bart Verbruggen':'فيربروغن','David de Gea':'دي خيا','Virgil van Dijk':'فان دايك','Son Heung-Min':'سون','Vinícius Júnior':'فينيسيوس','Ahmed Sayed Zizo':'زيزو','Bukayo Saka':'ساكا','Martin Ødegaard':'أوديغارد','Declan Rice':'رايس','Bruno Fernandes':'برونو فيرنانديز','Cole Palmer':'بالمر','Phil Foden':'فودين','Kevin De Bruyne':'دي بروين','Kylian Mbappé':'مبابي','Lamine Yamal':'لامين يامال','Jude Bellingham':'بيلينغهام','Harry Kane':'كين','Robert Lewandowski':'ليفاندوفسكي','Lionel Messi':'ميسي','Cristiano Ronaldo':'رونالدو','Neymar':'نيمار','Trent Alexander-Arnold':'أرنولد','Alisson Becker':'أليسون','Ederson':'إيدرسون','Thibaut Courtois':'كورتوا','Marc-André ter Stegen':'شتيغن','Raphinha':'رافينيا','Pedri':'بيدري','Rodri':'رودري','Bernardo Silva':'برناردو سيلفا','Jamal Musiala':'موسيالا','Florian Wirtz':'فيرتز','Lautaro Martínez':'لاوتارو','Khvicha Kvaratskhelia':'كفاراتسخيليا','Ousmane Dembélé':'ديمبيلي','Viktor Gyökeres':'غيوكيريس','Alexander Isak':'إيزاك','Dominik Szoboszlai':'سوبوسلاي','Cody Gakpo':'غاكبو','Luis Díaz':'لويس دياز','Omar Marmoush':'مرموش','Mostafa Mohamed':'مصطفى محمد','Trezeguet':'تريزيغيه','Emam Ashour':'إمام عاشور','Hussein El Shahat':'الشحات','Mohamed El Shenawy':'الشناوي','Achraf Hakimi':'حكيمي','Brahim Díaz':'إبراهيم دياز','Sadio Mané':'ماني','Riyad Mahrez':'محرز','Victor Osimhen':'أوسيمين','Ademola Lookman':'لوكمان',
};
function translit(s) {
  if (!s) return '';
  const map = {sh:'ش',ch:'تش',th:'ث',kh:'خ',gh:'غ',ph:'ف',ck:'ك',qu:'كو',x:'كس',a:'ا',b:'ب',c:'ك',d:'د',e:'ي',f:'ف',g:'غ',h:'ه',i:'ي',j:'ج',k:'ك',l:'ل',m:'م',n:'ن',o:'و',p:'ب',q:'ك',r:'ر',s:'س',t:'ت',u:'و',v:'ف',w:'و',y:'ي',z:'ز'};
  let out = '', t = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, '');
  for (let i = 0; i < t.length;) {
    if (t[i] === ' ') { out += ' '; i++; continue; }
    const two = t.substr(i, 2);
    if (map[two]) { out += map[two]; i += 2; } else { out += map[t[i]] || ''; i++; }
  }
  return out.replace(/\s+/g, ' ').trim();
}
function teamAr(name) { return TEAM_AR[name] || translit(name) || name; }
function playerAr(name) {
  if (!name) return '';
  if (PLAYER_AR[name]) return PLAYER_AR[name];
  const parts = name.trim().split(/\s+/);
  const known = parts.length > 1 ? parts.slice(1).join(' ') : parts[0]; // famous surname
  return translit(known) || name;
}

/* ---------------- cache ---------------- */
const cache = new Map(); const inflight = new Map();
async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data;
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try { const data = await fn(); cache.set(key, { at: Date.now(), data }); return data; }
    catch (e) { if (hit) return hit.data; throw e; }
    finally { inflight.delete(key); }
  })();
  inflight.set(key, p); return p;
}
async function fetchJSON(url, timeout = 12000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { headers: UA, signal: ctl.signal });
    if (!r.ok) throw new Error(url + ' -> ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
async function fetchText(url, timeout = 12000, attempt = 0) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { headers: { ...UA, Accept: 'application/rss+xml,text/xml,*/*' }, signal: ctl.signal, redirect: 'follow' });
    if (!r.ok) throw new Error(url + ' -> ' + r.status);
    return await r.text();
  } catch (e) {
    if (attempt < 5) { await new Promise(r => setTimeout(r, 800)); return fetchText(url, timeout, attempt + 1); }
    throw e;
  } finally { clearTimeout(t); }
}
const cairoDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const espnDate = iso => iso.replace(/-/g, '');

/* ---------------- normalization ---------------- */
function normEspnEvent(ev, league) {
  const comp = (ev.competitions || [])[0] || {};
  const st = (comp.status && comp.status.type) || {};
  const cs = comp.competitors || [];
  const home = cs.find(c => c.homeAway === 'home') || cs[0] || {};
  const away = cs.find(c => c.homeAway === 'away') || cs[1] || {};
  const team = c => ({
    id: c.team && c.team.id, name: c.team && c.team.displayName,
    ar: teamAr(c.team && c.team.displayName),
    logo: c.team && (c.team.logo || (c.team.logos && c.team.logos[0] && c.team.logos[0].href)),
    score: c.score != null ? Number(c.score) : null,
    form: c.form || null,
  });
  const broadcasts = [];
  (comp.broadcasts || []).forEach(b => (b.names || []).forEach(n => broadcasts.push(n)));
  (comp.geoBroadcasts || []).forEach(b => { if (b.media && b.media.shortName) broadcasts.push(b.media.shortName); });
  return {
    id: ev.id, league: league.code, leagueAr: league.ar, famous: !!league.famous,
    date: ev.date, state: st.state || 'pre', // pre | in | post
    statusAr: st.state === 'post' ? 'انتهت' : st.state === 'in' ? (st.shortDetail || 'مباشر') : null,
    clock: comp.status && comp.status.displayClock, detail: st.detail, shortDetail: st.shortDetail,
    home: team(home), away: team(away),
    venue: comp.venue && comp.venue.fullName, venueCity: comp.venue && comp.venue.address && comp.venue.address.city,
    broadcasts: [...new Set(broadcasts)],
    channelHint: league.channel || null,
  };
}
async function espnMatches(league, dateIso) {
  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${league.code}/scoreboard?dates=${espnDate(dateIso)}&limit=100`;
  const j = await fetchJSON(url);
  return (j.events || []).map(ev => normEspnEvent(ev, league));
}
async function egyptMatches(dateIso) {
  const league = leagueByCode['egy.1'];
  const key = process.env.THESPORTSDB_KEY || '123';
  const j = await fetchJSON(`https://www.thesportsdb.com/api/v1/json/${key}/eventsday.php?d=${dateIso}&l=${league.tsdb}`);
  let events = j.events || [];
  if (!events.length) { // next fixtures so the section is never misleadingly blank
    const [next, past] = await Promise.allSettled([
      fetchJSON(`https://www.thesportsdb.com/api/v1/json/${key}/eventsnextleague.php?id=${league.tsdb}`),
      fetchJSON(`https://www.thesportsdb.com/api/v1/json/${key}/eventspastleague.php?id=${league.tsdb}`),
    ]);
    const pool = [...(next.value?.events || []), ...(past.value?.events || [])];
    events = pool.filter(e => e.dateEvent === dateIso);
  }
  return events.map(e => {
    const finished = e.intHomeScore != null && e.strStatus && /finished|ft/i.test(e.strStatus);
    const live = e.strStatus && /live|1h|2h|ht/i.test(e.strStatus);
    return {
      id: 'tsdb-' + e.idEvent, league: 'egy.1', leagueAr: league.ar, famous: true,
      date: e.strTimestamp ? e.strTimestamp + 'Z' : `${e.dateEvent}T${e.strTime || '00:00:00'}Z`,
      state: finished ? 'post' : live ? 'in' : 'pre',
      statusAr: finished ? 'انتهت' : live ? 'مباشر' : null, clock: e.strProgress || null,
      home: { id: e.idHomeTeam, name: e.strHomeTeam, ar: teamAr(e.strHomeTeam), logo: e.strHomeTeamBadge, score: e.intHomeScore != null ? Number(e.intHomeScore) : null },
      away: { id: e.idAwayTeam, name: e.strAwayTeam, ar: teamAr(e.strAwayTeam), logo: e.strAwayTeamBadge, score: e.intAwayScore != null ? Number(e.intAwayScore) : null },
      venue: e.strVenue || null, broadcasts: [], channelHint: league.channel, source: 'TheSportsDB',
    };
  });
}
async function getMatches(dateIso) {
  return cached('matches:' + dateIso, 12000, async () => {
    const results = await Promise.allSettled(LEAGUES.map(l =>
      l.code === 'egy.1' ? egyptMatches(dateIso) : espnMatches(l, dateIso)));
    const sections = LEAGUES.map((l, i) => ({
      code: l.code, ar: l.ar, country: l.country, region: l.region, famous: !!l.famous,
      matches: results[i].status === 'fulfilled' ? results[i].value : [],
      error: results[i].status === 'rejected' ? 'المصدر غير متاح مؤقتًا' : null,
    })).filter(s => s.matches.length || s.famous);
    const all = sections.flatMap(s => s.matches);
    return {
      date: dateIso, updatedAt: new Date().toISOString(), timezone: 'Africa/Cairo',
      liveCount: all.filter(m => m.state === 'in').length,
      total: all.length, sections,
    };
  });
}

/* match detail: events, lineups, stats, broadcasts */
async function getMatchDetail(leagueCode, eventId) {
  return cached(`match:${leagueCode}:${eventId}`, 12000, async () => {
    if (leagueCode === 'egy.1') {
      return { unavailable: true, reason: 'أحداث وتشكيلات ماتشات الدوري المصري غير متاحة من المصدر المجاني حاليًا', events: [], lineups: null };
    }
    const j = await fetchJSON(`https://site.api.espn.com/apis/site/v2/sports/soccer/${leagueCode}/summary?event=${eventId}`);
    const comp = j.header?.competitions?.[0] || {};
    const st = comp.status?.type || {};
    const teams = (comp.competitors || []).map(c => ({
      id: c.team?.id, name: c.team?.displayName, ar: teamAr(c.team?.displayName),
      logo: c.team?.logo, score: c.score != null ? Number(c.score) : null, homeAway: c.homeAway,
    }));
    const keyEvents = (j.keyEvents || []).map(e => {
      const type = (e.type?.text || '').toLowerCase();
      const participants = (e.participants || []).map(p => ({ name: p.athlete?.displayName, ar: playerAr(p.athlete?.displayName) }));
      return {
        minute: e.clock?.displayValue || '', period: e.period?.number || null,
        kind: type.includes('goal') ? 'goal' : type.includes('yellow') ? 'yellow' : type.includes('red') ? 'red'
          : type.includes('substitution') ? 'sub' : type.includes('penalty') ? 'penalty' : 'other',
        typeAr: type.includes('goal') ? 'هدف' : type.includes('yellow') ? 'كارت أصفر' : type.includes('red') ? 'كارت أحمر'
          : type.includes('substitution') ? 'تبديل' : e.type?.text || '',
        teamId: e.team?.id, players: participants,
        scoreAfter: e.homeScore != null ? `${e.homeScore} - ${e.awayScore}` : ((e.text||'').match(/\b(\d+)\s*,[^.]*\b(\d+)\b/) ? RegExp.$1 + ' - ' + RegExp.$2 : null),
        text: e.text || '',
      };
    }).filter(e => e.kind !== 'other' || /kickoff|halftime|full time/i.test(e.text));
    const lineups = (j.rosters || []).map(r => ({
      teamId: r.team?.id, name: r.team?.displayName, ar: teamAr(r.team?.displayName),
      logo: r.team?.logo, formation: r.formation || null,
      starters: (r.roster || []).filter(p => p.starter).map(p => ({
        name: p.athlete?.displayName, ar: playerAr(p.athlete?.displayName),
        jersey: p.jersey, position: p.position?.abbreviation || '',
        formationPlace: p.formationPlace || null,
        headshot: p.athlete?.headshot?.href || null,
      })),
      subs: (r.roster || []).filter(p => !p.starter).map(p => ({
        name: p.athlete?.displayName, ar: playerAr(p.athlete?.displayName),
        jersey: p.jersey, position: p.position?.abbreviation || '',
        headshot: p.athlete?.headshot?.href || null,
      })),
    }));
    const stats = (j.boxscore?.teams || []).map(t => ({
      teamId: t.team?.id, ar: teamAr(t.team?.displayName),
      statistics: (t.statistics || []).map(s => ({ name: s.name, label: s.label, value: s.displayValue })),
    }));
    const broadcasts = [];
    (j.broadcasts || []).forEach(b => { if (b.media?.name) broadcasts.push(b.media.name); });
    (comp.broadcasts || []).forEach(b => (b.names || []).forEach(n => broadcasts.push(n)));
    return {
      id: eventId, league: leagueCode, state: st.state, statusAr: st.state === 'post' ? 'انتهت' : st.shortDetail,
      clock: comp.status?.displayClock, date: comp.date, teams,
      venue: j.gameInfo?.venue?.fullName, venueCity: j.gameInfo?.venue?.address?.city,
      referee: (j.gameInfo?.officials || []).find(o => /referee/i.test(o.position?.name || ''))?.displayName || null,
      events: keyEvents, lineups, stats,
      broadcasts: [...new Set(broadcasts)],
      channelHint: leagueByCode[leagueCode]?.channel || null,
      updatedAt: new Date().toISOString(),
    };
  });
}

/* standings + scorers */
async function getLeague(code) {
  return cached('league:' + code, 10 * 60 * 1000, async () => {
    const league = leagueByCode[code];
    if (code === 'egy.1') {
      const key = process.env.THESPORTSDB_KEY || '123';
      const season = process.env.EGYPT_SEASON || '2026-2027';
      const j = await fetchJSON(`https://www.thesportsdb.com/api/v1/json/${key}/lookuptable.php?l=${league.tsdb}&s=${season}`);
      return {
        code, ar: league.ar, source: 'TheSportsDB',
        standings: (j.table || []).map(r => ({
          rank: Number(r.intRank), team: r.strTeam, ar: teamAr(r.strTeam), logo: r.strBadge,
          played: Number(r.intPlayed), win: Number(r.intWin), draw: Number(r.intDraw), loss: Number(r.intLoss),
          gf: Number(r.intGoalsFor), ga: Number(r.intGoalsAgainst), gd: Number(r.intGoalDifference),
          points: Number(r.intPoints), form: r.strForm || '',
        })),
        scorers: [], scorersNote: 'هدافو الدوري المصري غير متاحين من المصدر المجاني حاليًا',
      };
    }
    const [standingsRes, scoreboardRes] = await Promise.allSettled([
      fetchJSON(`https://site.web.api.espn.com/apis/v2/sports/soccer/${code}/standings`),
      fetchJSON(`https://site.web.api.espn.com/apis/site/v2/sports/soccer/${code}/statistics`),
    ]);
    let standings = [];
    if (standingsRes.status === 'fulfilled') {
      const entries = standingsRes.value.children?.[0]?.standings?.entries || standingsRes.value.standings?.entries || [];
      standings = entries.map((e, i) => {
        const stat = n => { const s = (e.stats || []).find(x => x.name === n); return s ? s.value : null; };
        return {
          rank: stat('rank') || i + 1, team: e.team?.displayName, ar: teamAr(e.team?.displayName),
          logo: e.team?.logos?.[0]?.href, played: stat('gamesPlayed'), win: stat('wins'),
          draw: stat('ties'), loss: stat('losses'), gf: stat('pointsFor'), ga: stat('pointsAgainst'),
          gd: stat('pointDifferential'), points: stat('points'),
          form: (e.stats || []).find(x => x.name === 'overall')?.summary || '',
        };
      });
    }
    let scorers = [], assists = [];
    if (scoreboardRes.status === 'fulfilled') {
      const leaders = scoreboardRes.value.stats || [];
      const mapLeader = l => (l.leaders || []).map(x => ({
        name: x.athlete?.displayName, ar: playerAr(x.athlete?.displayName),
        team: x.team?.displayName, teamAr: teamAr(x.team?.displayName),
        value: x.value, headshot: x.athlete?.headshot?.href || null,
      }));
      const goals = leaders.find(l => /goals/i.test(l.name || l.displayName || ''));
      const ast = leaders.find(l => /assists/i.test(l.name || l.displayName || ''));
      if (goals) scorers = mapLeader(goals);
      if (ast) assists = mapLeader(ast);
    }
    return { code, ar: league?.ar || code, source: 'ESPN', standings, scorers, assists,
      scorersNote: scorers.length ? null : 'الهدافون غير متاحين من المصدر المجاني حاليًا' };
  });
}

/* fantasy (official FPL) */
async function getFantasy() {
  return cached('fantasy', 15 * 60 * 1000, async () => {
    const j = await fetchJSON('https://fantasy.premierleague.com/api/bootstrap-static/', 20000);
    const teams = Object.fromEntries((j.teams || []).map(t => [t.id, t.name]));
    const pos = { 1: 'حارس', 2: 'مدافع', 3: 'وسط', 4: 'مهاجم' };
    const players = (j.elements || []).map(p => ({
      id: p.id, name: p.web_name, fullName: `${p.first_name} ${p.second_name}`,
      ar: playerAr(`${p.first_name} ${p.second_name}`) || p.web_name,
      team: teams[p.team], teamAr: teamAr(teams[p.team]), position: pos[p.element_type],
      price: p.now_cost / 10, points: p.total_points, gwPoints: p.event_points,
      form: Number(p.form), ownership: Number(p.selected_by_percent),
      goals: p.goals_scored, assists: p.assists, cleanSheets: p.clean_sheets,
      bonus: p.bonus, minutes: p.minutes, photo: p.photo ? `https://resources.premierleague.com/premierleague/photos/players/110x140/p${p.photo.replace('.jpg', '.png')}` : null,
      status: p.status, news: p.news || '',
    })).sort((a, b) => b.points - a.points);
    const gw = (j.events || []).find(e => e.is_current) || (j.events || []).find(e => e.is_next);
    return { updatedAt: new Date().toISOString(), gameweek: gw ? gw.id : null, players };
  });
}

/* Arabic news RSS */
const NEWS_SOURCES = [
  { name: 'اليوم السابع', scope: 'egypt', url: 'https://www.youm7.com/rss/SectionRss?SectionID=298' },
  { name: 'فيتو', scope: 'egypt', url: 'https://www.vetogate.com/rss' },
  { name: 'RT عربي', scope: 'world', url: 'https://arabic.rt.com/rss/sport/' },
  { name: 'سكاي نيوز عربية', scope: 'world', url: 'https://www.skynewsarabia.com/rss/sport.xml' },
];
function parseRss(xml, source) {
  const items = [];
  const blocks = xml.split(/<item[\s>]/).slice(1, 16);
  for (const b of blocks) {
    const pick = tag => {
      const m = b.match(new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`, 'i'));
      return m ? m[1].replace(/<[^>]+>/g, '').replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&#39;/g,"'").trim() : '';
    };
    const title = pick('title'), link = pick('link');
    if (title && link) items.push({ title, link, source: source.name, scope: source.scope, date: pick('pubDate') });
  }
  return items;
}
async function getNews() {
  return cached('news', 10 * 60 * 1000, async () => {
    const results = await Promise.allSettled(NEWS_SOURCES.map(async s => parseRss(await fetchText(s.url), s)));
    const items = results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
    return { updatedAt: new Date().toISOString(), items,
      note: items.length ? null : 'الأخبار غير متاحة مؤقتًا من المصادر' };
  });
}

/* broadcast / satellite (verified public info only, no invented frequencies for a match) */
const SATELLITES = [
  { name: 'أموس', position: '4°W', note: 'قنوات رياضية أوروبية وإسرائيلية، بعضها مفتوح' },
  { name: 'يوتلسات 16A', position: '16°E', note: 'قنوات البلقان الرياضية' },
  { name: 'هوت بيرد', position: '13°E', note: 'قنوات أوروبية كثيرة، أغلب الرياضية مشفرة' },
  { name: 'أسترا', position: '19.2°E', note: 'قنوات ألمانية وفرنسية وإسبانية' },
  { name: 'يوتلسات 9B', position: '9°E', note: 'بعض القنوات الرياضية الأوروبية' },
  { name: 'ثور', position: '0.8°W', note: 'قنوات شمال وشرق أوروبا' },
  { name: 'هيسباسات', position: '30°W', note: 'قنوات إسبانية وبرتغالية' },
  { name: 'نايل سات', position: '7°W', note: 'أون سبورت للدوري المصري' },
  { name: 'عرب سات بدر', position: '26°E', note: 'قنوات عربية ورياضية' },
  { name: 'إسحاق سات / سهيل سات', position: '25.5°E', note: 'beIN SPORTS (مشفرة باشتراك)' },
];
function broadcastInfo(leagueCode, broadcasts) {
  const league = leagueByCode[leagueCode];
  const exact = (broadcasts || []).filter(b => /bein sports\s*\d|bein\s*4k|on sport\s*\d|ssc\s*\d|ad sports\s*\d/i.test(b));
  return {
    channels: broadcasts || [],
    exactChannels: exact,
    rightsHint: league?.channel || null,
    exactNote: exact.length ? null : 'رقم القناة بالظبط غير مؤكد بعد من المصدر، تابع جدول القناة الرسمي',
    satellites: SATELLITES,
    feedsNote: 'الفيدات بتتغير كل ماتش ومش مؤكدة عندنا؛ لا ننشر ترددات أو مفاتيح غير موثقة علنًا',
  };
}

/* other sports */
async function getSport(sportAr) {
  const endpoint = OTHER_SPORTS[sportAr];
  if (!endpoint) return { sport: sportAr, events: [], note: 'لا يوجد مصدر مجاني موثّق لهذه الرياضة حاليًا' };
  return cached('sport:' + sportAr, 5 * 60 * 1000, async () => {
    const j = await fetchJSON(`https://site.api.espn.com/apis/site/v2/sports/${endpoint}/scoreboard`);
    return { sport: sportAr, events: (j.events || []).slice(0, 30).map(e => ({
      id: e.id, name: e.name, date: e.date,
      state: e.competitions?.[0]?.status?.type?.state,
      detail: e.competitions?.[0]?.status?.type?.shortDetail,
    })) };
  });
}

/* ---------------- HTTP ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=10, stale-while-revalidate=20', 'Access-Control-Allow-Origin': '*' });
  res.end(body);
}
async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = decodeURIComponent(url.pathname);
  try {
    if (p === '/api/health') return sendJson(res, 200, { ok: true, app: '74 Score', time: new Date().toISOString(), cairoDate: cairoDate() });
    if (p === '/api/matches') {
      const date = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('date') || '') ? url.searchParams.get('date') : cairoDate();
      return sendJson(res, 200, await getMatches(date));
    }
    let m;
    if ((m = p.match(/^\/api\/match\/([^/]+)\/([^/]+)$/))) {
      const detail = await getMatchDetail(m[1], m[2]);
      return sendJson(res, 200, { ...detail, broadcast: broadcastInfo(m[1], detail.broadcasts) });
    }
    if ((m = p.match(/^\/api\/league\/([^/]+)$/))) {
      if (!leagueByCode[m[1]]) return sendJson(res, 404, { error: 'دوري غير معروف' });
      return sendJson(res, 200, await getLeague(m[1]));
    }
    if (p === '/api/fantasy') return sendJson(res, 200, await getFantasy());
    if (p === '/api/news') return sendJson(res, 200, await getNews());
    if (p === '/api/sports') return sendJson(res, 200, { sports: SPORTS });
    if ((m = p.match(/^\/api\/sport\/(.+)$/))) return sendJson(res, 200, await getSport(m[1]));
    if (p === '/api/broadcast') return sendJson(res, 200, broadcastInfo(url.searchParams.get('league') || '', []));
    if (p.startsWith('/api/')) return sendJson(res, 404, { error: 'غير موجود' });

    const filePath = path.join(__dirname, 'public', p === '/' ? 'index.html' : p);
    if (!filePath.startsWith(path.join(__dirname, 'public'))) { res.writeHead(403); return res.end(); }
    fs.readFile(filePath, (err, data) => {
      if (err) { // SPA fallback
        return fs.readFile(path.join(__dirname, 'public', 'index.html'), (e2, html) => {
          if (e2) { res.writeHead(500); return res.end('74 Score'); }
          res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' }); res.end(html);
        });
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream', 'Cache-Control': 'public, max-age=3600' });
      res.end(data);
    });
  } catch (e) {
    console.error(p, e.message);
    sendJson(res, 502, { error: 'المصدر غير متاح مؤقتًا، حاول تاني', detail: String(e.message || e) });
  }
}
const server = http.createServer(handler);

/* warm cache + live refresh every 30s (shared by all visitors) */
async function warm() {
  try { const d = await getMatches(cairoDate()); console.log(`[74score] ${d.date} matches=${d.total} live=${d.liveCount} updated=${d.updatedAt}`); }
  catch (e) { console.error('[74score] warm failed', e.message); }
}
if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`74 Score running on http://localhost:${PORT}`);
    warm();
    setInterval(() => { cache.delete('matches:' + cairoDate()); warm(); }, 15000);
  });
}
module.exports = handler;
module.exports.handler = handler;
