// The 9 workspaces (v11: + « Matières ») of the main navigation. Every existing page belongs to exactly one
// workspace; inside a workspace, its tools are shown as tabs (WorkspaceBar) and as cards (hub).
// `match` lists extra path prefixes that belong to a tool (e.g. a lesson belongs to "Cours").
// Flags: staff = professors/admins only; ai = hidden when the admin switches the assistant off.
// v12: subject = ['svt', …] → shown only while that subject is the selected one (SVT tools stay in SVT;
// their routes keep working from anywhere, and the SVT dashboard links to all of them).

export const WORKSPACES = [
  {
    id: 'dashboard', to: '/app', icon: 'home', end: true,
    label: { fr: 'Tableau de bord', ar: 'لوحة القيادة' },
    desc: { fr: 'Votre journée, votre activité et votre progression.', ar: 'يومك ونشاطك وتقدمك.' },
    tools: [
      { to: '/app', end: true, icon: 'home', label: { fr: 'Accueil', ar: 'الرئيسية' }, desc: 'Tâches du jour, activité récente, raccourcis.' },
      { to: '/app/progression', icon: 'chart', label: { fr: 'Progression', ar: 'التقدم' }, desc: 'Maîtrise par chapitre, série, badges.' },
      { to: '/app/enseignant', icon: 'chart', staff: true, label: { fr: 'Tableau professeur', ar: 'لوحة الأستاذ' }, desc: 'Classes, élèves à suivre, copies, rapports PDF/Excel.' },
      { to: '/app/corrections', icon: 'check', staff: true, label: { fr: 'Corrections', ar: 'التصحيح' }, desc: 'Toutes les copies à corriger, barème, commentaires.' },
      { module: 'points', to: '/app/points', icon: 'star', label: { fr: 'Ilmova Points', ar: 'نقاط إلموفا' }, desc: 'Points, niveaux, badges, classements, récompenses.' },
    ],
  },
  {
    id: 'matieres', to: '/app/matieres', icon: 'layers', end: true,
    label: { fr: 'Matières', ar: 'المواد' },
    desc: { fr: 'SVT, maths, physique-chimie, anglais et philosophie, adaptés à votre filière.', ar: 'علوم الحياة والأرض، الرياضيات، الفيزياء والكيمياء، الإنجليزية والفلسفة حسب شعبتك.' },
    tools: [
      { to: '/app/matieres', end: true, icon: 'layers', label: { fr: 'Toutes mes matières', ar: 'كل موادي' }, desc: 'Choisir sa filière, voir ses matières.' },
      { to: '/app/matieres/svt', icon: 'dna', label: { fr: 'SVT', ar: 'علوم الحياة والأرض' }, desc: 'Biologie, géologie, laboratoire.' },
      { to: '/app/matieres/math', icon: 'calc', label: { fr: 'Mathématiques', ar: 'الرياضيات' }, desc: 'Analyse, suites, complexes, probabilités.' },
      { to: '/app/matieres/pc', icon: 'beaker', label: { fr: 'Physique-Chimie', ar: 'الفيزياء والكيمياء' }, desc: 'Ondes, électricité, mécanique, chimie.' },
      { to: '/app/matieres/anglais', icon: 'globe', label: { fr: 'Anglais', ar: 'الإنجليزية' }, desc: 'Grammar, vocabulary, reading, writing.' },
      { to: '/app/matieres/philo', icon: 'star', label: { fr: 'Philosophie', ar: 'الفلسفة' }, desc: 'Notions, auteurs, dissertation.' },
    ],
  },
  {
    id: 'apprendre', to: '/app/apprendre', icon: 'book',
    label: { fr: 'Apprendre', ar: 'تعلّم' },
    desc: { fr: 'Le programme de chaque matière, les cours, les vidéos, les documents et le vocabulaire.', ar: 'برنامج كل مادة، الدروس، الفيديوهات، الوثائق والمصطلحات.' },
    tools: [
      { to: '/app/programme', icon: 'layers', label: { fr: 'Programme', ar: 'البرنامج' }, desc: 'Unités, chapitres et leçons par matière et filière.', match: ['/app/chapitre/'] },
      { to: '/app/cours', icon: 'book', label: { fr: 'Cours', ar: 'الدروس' }, desc: 'Leçons en français, arabe et darija.', match: ['/app/cours/'] },
      { to: '/app/ressources', icon: 'map', label: { fr: 'Carte des ressources', ar: 'خريطة الموارد' }, desc: 'Ce qui existe pour chaque chapitre.' },
      { module: 'videos', to: '/app/videos', icon: 'film', label: { fr: 'Vidéothèque', ar: 'مكتبة الفيديو' }, desc: 'Par matière, chapitre, professeur ; reprise de lecture.', match: ['/app/videos/'] },
      { to: '/app/documents', icon: 'file', label: { fr: 'Bibliothèque', ar: 'المكتبة' }, desc: 'Documents publiés de la matière et vos fichiers.', match: ['/app/lecteur/'] },
      { to: '/app/recherche', icon: 'search', label: { fr: 'Recherche', ar: 'البحث' }, desc: 'Tout le contenu : leçons, PDF, vidéos, exercices, examens, philosophie.' },
      { to: '/app/ma-bibliotheque', icon: 'star', label: { fr: 'Ma bibliothèque', ar: 'مكتبتي' }, desc: 'Favoris, lectures en cours, mes signalements.' },
      { subject: ['philo'], to: '/app/philosophie', icon: 'bulb', label: { fr: 'Philosophie (méthode BAC)', ar: 'مساعد الفلسفة' }, desc: 'Type de question, méthodologie, correction, philosophes, concepts.', match: ['/app/philosophie/'] },
      { to: '/app/dictionnaire', icon: 'dict', label: { fr: 'Dictionnaire', ar: 'القاموس' }, desc: 'Termes FR/AR avec définitions.' },
      { module: 'assistant', to: '/app/assistant', icon: 'sparkle', ai: true, label: { fr: 'Tuteur IA', ar: 'المساعد' }, desc: 'Les 5 matières : calculs pas à pas, dissertation, grammaire, sources.' },
    ],
  },
  {
    id: 'entrainer', to: '/app/entrainement', icon: 'target',
    label: { fr: 'S’entraîner', ar: 'تدرّب' },
    desc: { fr: 'QCM, flashcards, exercices corrigés et analyse de documents.', ar: 'أسئلة متعددة الاختيارات، بطاقات، تمارين وتحليل الوثائق.' },
    tools: [
      { to: '/app/qcm', icon: 'list', label: { fr: 'QCM', ar: 'اختيار من متعدد' }, desc: 'Chronométrés, corrigés, défi du jour.' },
      { to: '/app/flashcards', icon: 'cards', label: { fr: 'Flashcards', ar: 'بطاقات' }, desc: 'Répétition espacée (Leitner).' },
      { to: '/app/revisions', icon: 'repeat', label: { fr: 'Révisions', ar: 'مراجعة' }, desc: 'Révision ciblée et simulation BAC.' },
      { to: '/app/exercices', icon: 'pen', label: { fr: 'Exercices', ar: 'تمارين' }, desc: 'Exercices type BAC corrigés.' },
      { subject: ['svt'], module: 'reasoning', to: '/app/raisonnement', icon: 'beaker', label: { fr: 'Raisonnement', ar: 'الاستدلال العلمي' }, desc: 'Hypothèse, variables, graphiques, conclusion : corrigé pas à pas.' },
      { subject: ['svt'], to: '/app/analyse', icon: 'search', label: { fr: 'Analyse de documents', ar: 'تحليل الوثائق' }, desc: 'Exercices d’exploitation de documents.' },
      { subject: ['svt'], module: 'atelier', to: '/app/atelier', icon: 'chart', label: { fr: 'Analyse guidée', ar: 'تحليل موجّه' }, desc: 'Réponse en 3 étapes + grille BAC.' },
    ],
  },
  {
    id: 'bac', to: '/app/espace-bac', icon: 'cap',
    label: { fr: 'Espace BAC', ar: 'فضاء الباكالوريا' },
    desc: { fr: 'Sujets d’examen, outils de calcul BAC, méthode et contrôles.', ar: 'مواضيع الامتحان، أدوات الحساب، المنهجية والفروض.' },
    tools: [
      { to: '/app/bac', end: true, icon: 'archive', label: { fr: 'Examens BAC', ar: 'امتحانات الباك' }, desc: 'Par matière, filière, année, session ; salle d’examen chronométrée.', match: ['/app/bac/examen/'] },
      { to: '/app/bac/resultats', icon: 'chart', label: { fr: 'Mes résultats', ar: 'نتائجي' }, desc: 'Copies rendues, notes, moyenne par matière.' },
      { to: '/app/examens', icon: 'clipboard', label: { fr: 'Devoirs & examens blancs', ar: 'فروض وامتحانات تجريبية' }, desc: 'Sujets A4 conçus par les professeurs, simulation chronométrée.', match: ['/app/examens/'] },
      { subject: ['svt'], to: '/app/outils', icon: 'calc', label: { fr: 'Outils BAC', ar: 'أدوات الباك' }, desc: 'Échiquier, calculs, code génétique, P-T…' },
      { to: '/app/controle', icon: 'print', staff: true, label: { fr: 'Générer un contrôle', ar: 'إنشاء فرض' }, desc: 'Sujet + corrigé imprimables.' },
    ],
  },
  {
    id: 'labo', to: '/app/laboratoire', icon: 'flask', end: true, subject: ['svt'],
    label: { fr: 'Laboratoire SVT', ar: 'مختبر علوم الحياة والأرض' },
    desc: { fr: 'SVT : expériences, manipulations, modèles 3D, animations et protocoles.', ar: 'تجارب، مناولات، نماذج ثلاثية الأبعاد، رسوم متحركة وبروتوكولات.' },
    tools: [
      { to: '/app/simulations', icon: 'beaker', label: { fr: 'Expériences', ar: 'تجارب' }, desc: 'Simulations paramétrables (χ², Hardy-Weinberg…).' },
      { to: '/app/manipulations', icon: 'flask', label: { fr: 'Manipulations', ar: 'مناولات' }, desc: '9 TP : ADN, levures, myogramme, Ouchterlony…' },
      { to: '/app/laboratoire/3d', icon: 'cube', label: { fr: 'Modèles 3D', ar: 'نماذج ثلاثية' }, desc: '8 modèles interactifs du programme.' },
      { to: '/app/animations', icon: 'film', label: { fr: 'Animations', ar: 'رسوم متحركة' }, desc: 'Mécanismes animés + schémas à légender.', match: ['/app/schemas'] },
      { to: '/app/laboratoire/protocoles', icon: 'clipboard', label: { fr: 'Protocoles', ar: 'بروتوكولات' }, desc: 'Bibliothèque des expériences du programme.' },
      { to: '/app/laboratoire/resultats', icon: 'results', label: { fr: 'Résultats', ar: 'النتائج' }, desc: 'Vos résultats expérimentaux enregistrés.' },
    ],
  },
  {
    id: 'atelier', to: '/app/atelier-scientifique', icon: 'ruler', end: true, subject: ['svt', 'math', 'pc'],
    label: { fr: 'Atelier scientifique', ar: 'الورشة العلمية' },
    desc: { fr: 'Graphes, tableaux, carnet (toutes matières) ; outils biologiques et géologiques (SVT) ; outils de travail, outils biologiques et outils géologiques.', ar: 'أدوات العمل، أدوات بيولوجية وأدوات جيولوجية.' },
    groups: { travail: 'Outils de travail', bio: 'Outils biologiques', geo: 'Outils géologiques' },
    tools: [
      { group: 'travail', to: '/app/atelier-scientifique/dessin', icon: 'draw', label: { fr: 'Dessin scientifique', ar: 'رسم علمي' }, desc: 'Schémas biologiques et géologiques légendés, export PNG/PDF.' },
      { group: 'travail', to: '/app/atelier-scientifique/graphes', icon: 'plot', label: { fr: 'Traceur de graphes', ar: 'راسم المبيانات' }, desc: 'Axes, échelles, plusieurs courbes, légende, export.' },
      { group: 'travail', to: '/app/atelier-scientifique/comparaison', icon: 'compare', label: { fr: 'Comparaison de courbes', ar: 'مقارنة المنحنيات' }, desc: 'Écarts, rapports, variations entre deux séries.' },
      { group: 'travail', to: '/app/atelier-scientifique/digitaliseur', icon: 'crosshair', label: { fr: 'Extraction de points', ar: 'استخراج النقط' }, desc: 'Coordonnées approximatives depuis l’image d’un graphe.' },
      { group: 'travail', to: '/app/atelier-scientifique/annotation', icon: 'highlight', label: { fr: 'Annotation de documents', ar: 'التعليق على الوثائق' }, desc: 'Surligner, noter, flécher un PDF ou une image.' },
      { group: 'travail', to: '/app/atelier-scientifique/tableaux', icon: 'table', label: { fr: 'Tableaux de données', ar: 'جداول المعطيات' }, desc: 'Colonnes, unités, titre, calculs, export PDF.' },
      { group: 'travail', to: '/app/atelier-scientifique/carnet', icon: 'notebook', label: { fr: 'Carnet de laboratoire', ar: 'دفتر المختبر' }, desc: 'Objectif, hypothèse, protocole, résultats, conclusion.' },
      { group: 'travail', to: '/app/atelier-scientifique/images', icon: 'image', label: { fr: 'Créateur d’images IA', ar: 'مولّد الصور بالذكاء الاصطناعي' }, desc: 'Une description → une illustration pour vos fiches et exposés.' },
      { group: 'travail', to: '/app/atelier-scientifique/unites', icon: 'swap', label: { fr: 'Convertisseur d’unités', ar: 'محول الوحدات' }, desc: 'Unités rencontrées en 2BAC SVT.' },
      { group: 'bio', subject: ['svt'], to: '/app/atelier-scientifique/genetique', icon: 'dna', label: { fr: 'Calculateur génétique', ar: 'حاسبة الوراثة' }, desc: 'Probabilités, effectifs attendus et χ², étape par étape.' },
      { group: 'bio', subject: ['svt'], to: '/app/atelier-scientifique/molecules', icon: 'dna', label: { fr: 'Molécules 3D', ar: 'جزيئات ثلاثية الأبعاد' }, desc: 'ADN, ARNt, hémoglobine S, myosine, anticorps : vraies structures (PDB).' },
      { group: 'bio', subject: ['svt'], ref: true, to: '/app/outils?outil=arbre', icon: 'users', label: { fr: 'Analyse d’arbres généalogiques', ar: 'تحليل شجرة النسب' }, desc: 'Déjà dans Outils BAC : mode de transmission par élimination.' },
      { group: 'bio', subject: ['svt'], ref: true, to: '/app/schemas', icon: 'pen', label: { fr: 'Schémas à légender', ar: 'رسوم للتسمية' }, desc: 'Déjà dans le Laboratoire : schémas du programme corrigés.' },
      { group: 'geo', subject: ['svt'], to: '/app/atelier-scientifique/coupe', icon: 'mountain', label: { fr: 'Coupe géologique', ar: 'مقطع جيولوجي' }, desc: 'Construire et interpréter une coupe (failles, plis, chevauchements).' },
      { group: 'geo', subject: ['svt'], to: '/app/atelier-scientifique/roches', icon: 'cube', label: { fr: 'Minéraux et roches', ar: 'المعادن والصخور' }, desc: 'Identifier les minéraux index et les roches métamorphiques/magmatiques.' },
      { group: 'geo', subject: ['svt'], to: '/app/atelier-scientifique/tectonique', icon: 'map', label: { fr: 'Explorateur tectonique', ar: 'مستكشف التكتونية' }, desc: 'Subduction, obduction, collision : chaînes récentes du programme.' },
      { group: 'geo', subject: ['svt'], to: '/app/atelier-scientifique/seismes', icon: 'map', label: { fr: 'Séismes en direct', ar: 'الزلازل مباشرة' }, desc: 'Carte mondiale en temps réel et coupe des foyers (plan de Benioff).' },
      { group: 'geo', subject: ['svt'], to: '/app/atelier-scientifique/temps', icon: 'clock', label: { fr: 'Échelle des temps', ar: 'السلم الجيولوجي' }, desc: 'Ères, périodes et orogenèses repères.' },
      { group: 'geo', subject: ['svt'], ref: true, to: '/app/outils?outil=pt', icon: 'chart', label: { fr: 'Diagramme P-T', ar: 'مخطط ض-ح' }, desc: 'Déjà dans Outils BAC : faciès et minéraux index.' },
    ],
  },
  {
    id: 'moi', to: '/app/mon-espace', icon: 'user', end: true,
    label: { fr: 'Mon espace', ar: 'فضائي' },
    desc: { fr: 'Planning, objectifs, notes, travaux enregistrés et historique.', ar: 'التخطيط، الأهداف، الملاحظات، الأعمال المحفوظة والسجل.' },
    tools: [
      { to: '/app/mon-espace', end: true, icon: 'star', label: { fr: 'Vue d’ensemble', ar: 'نظرة عامة' }, desc: 'Favoris, travaux enregistrés, historique.' },
      { to: '/app/bilan', icon: 'chart', label: { fr: 'Mon bilan', ar: 'حصيلتي' }, desc: 'Ma semaine, points à travailler, auto-évaluation, portfolio.' },
      { to: '/app/planning', icon: 'calendar', label: { fr: 'Planning', ar: 'التخطيط' }, desc: 'Calendrier de révision jusqu’au BAC.' },
      { to: '/app/objectifs', icon: 'focus', label: { fr: 'Objectifs & concentration', ar: 'الأهداف والتركيز' }, desc: 'Simulateur de moyenne, Pomodoro.' },
      { to: '/app/carnet', icon: 'notes', label: { fr: 'Mon carnet', ar: 'مذكرتي' }, desc: 'Notes personnelles par chapitre.' },
      { to: '/app/mes-listes', icon: 'list', label: { fr: 'Mes listes', ar: 'قوائمي' }, desc: 'Mon vocabulaire, mes questions au professeur.' },
      { to: '/app/attestations', icon: 'cap', label: { fr: 'Mes attestations', ar: 'شواهدي' }, desc: 'Attestations de progression par chapitre, avec QR code de vérification.' },
      { module: 'support', to: '/app/aide', icon: 'chat', label: { fr: 'Aide & support', ar: 'المساعدة والدعم' }, desc: 'Questions fréquentes, demander de l’aide à l’administration.' },
      { to: '/app/profil', icon: 'user', label: { fr: 'Profil', ar: 'الملف الشخصي' }, desc: 'Compte, mot de passe, classe.' },
      { to: '/app/parametres', icon: 'gear', label: { fr: 'Paramètres', ar: 'الإعدادات' }, desc: 'Langue, thème, données locales.' },
    ],
  },
  {
    id: 'communaute', to: '/app/messages', icon: 'users',
    label: { fr: 'Communauté', ar: 'المجتمع' },
    desc: { fr: 'Messages, classes, devoirs, tableaux et appels.', ar: 'الرسائل والأقسام والواجبات والسبورة والمكالمات.' },
    tools: [
      { module: 'messages', to: '/app/messages', icon: 'chat', badge: 'messages', label: { fr: 'Messages', ar: 'الرسائل' }, desc: 'Conversations privées et de groupe.' },
      { to: '/app/classes', icon: 'school', label: { fr: 'Mes classes', ar: 'أقسامي' }, desc: 'Annonces, devoirs, quiz en direct.', match: ['/app/devoirs/'] },
      { to: '/app/classes-virtuelles', icon: 'video', label: { fr: 'Classes virtuelles', ar: 'الأقسام الافتراضية' }, desc: 'Cours en direct : en ce moment, à venir, terminés.' },
      { module: 'boards', to: '/app/tableaux', icon: 'draw', label: { fr: 'Tableaux interactifs', ar: 'السبورة الذكية' }, desc: 'Tableau blanc partagé, annotation de PDF, en direct.' },
      { module: 'calls', to: '/app/appels', icon: 'clock', label: { fr: 'Appels', ar: 'المكالمات' }, desc: 'Historique, appels manqués, rappeler.' },
      { to: '/app/notifications', icon: 'bell', label: { fr: 'Notifications', ar: 'الإشعارات' }, desc: 'Tout ce que la plateforme vous a signalé.' },
    ],
  },
]

export const L = (obj, lang) => (typeof obj === 'string' ? obj : obj?.[lang] || obj?.fr || '')

export function toolMatches(tool, path) {
  if (tool.end ? path === tool.to : path === tool.to || path.startsWith(`${tool.to}/`)) return true
  return (tool.match || []).some((m) => path.startsWith(m))
}

// The workspace a path belongs to (hub path or any of its tools).
export function workspaceOf(path) {
  const p = path.replace(/\/+$/, '') || '/'
  return WORKSPACES.find((w) => p === w.to || w.tools.some((t) => toolMatches(t, p)))
    || WORKSPACES.find((w) => w.id !== 'dashboard' && p.startsWith(`${w.to}/`))
    || null
}

// Tabs show only the workspace's own tools; `ref` cards (a tool that lives in another
// workspace) appear on the hub only, so nothing is duplicated.
export function visibleTools(ws, { isStaff, showAi, withRefs = false, modulesOff = [], subject = null }) {
  return ws.tools.filter((t) => (!t.staff || isStaff) && (!t.ai || showAi) && (withRefs || !t.ref) && !(t.module && modulesOff.includes(t.module))
    && (!t.subject || !subject || t.subject.includes(subject)))
}

// v12: a workspace tied to some subjects (Laboratoire SVT…) is listed only while one of them is selected.
export const workspaceVisible = (ws, subject) => !ws.subject || !subject || ws.subject.includes(subject)

// v10.2: the module (switched off by the admin) that a path belongs to, if any.
export function offModuleFor(path, modulesOff = []) {
  if (!modulesOff.length) return null
  for (const ws of WORKSPACES) for (const t of ws.tools) {
    if (t.module && modulesOff.includes(t.module) && !t.ref && toolMatches(t, path)) return t
  }
  return null
}
