import { lazy, Suspense } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import AppLayout from './components/AppLayout'
import { Loading } from './components/States'
import Landing from './pages/Landing'

// Route-level code splitting: students never download admin code, and only the
// landing page and lab pull in three.js.
const Home = lazy(() => import('./pages/Home'))
const Assistant = lazy(() => import('./pages/Assistant'))
const Programme = lazy(() => import('./pages/Programme'))
const SubjectsHub = lazy(() => import('./pages/Subjects').then((m) => ({ default: m.SubjectsHub })))
const SubjectDashboard = lazy(() => import('./pages/Subjects').then((m) => ({ default: m.SubjectDashboard })))
const Courses = lazy(() => import('./pages/Courses'))
const Lesson = lazy(() => import('./pages/Lesson'))
const Dictionary = lazy(() => import('./pages/Dictionary'))
const Lab = lazy(() => import('./pages/Lab'))
const Settings = lazy(() => import('./pages/Settings'))
const Notifications = lazy(() => import('./pages/Notifications'))
const Calls = lazy(() => import('./pages/Calls'))
const Boards = lazy(() => import('./pages/Boards'))
const BoardPage = lazy(() => import('./pages/Board'))
const LiveClass = lazy(() => import('./pages/LiveClass'))
const Videos = lazy(() => import('./pages/Videos'))
const Points = lazy(() => import('./pages/Points'))
const TeacherDashboard = lazy(() => import('./pages/TeacherDashboard'))
const VideoWatch = lazy(() => import('./pages/VideoWatch'))
const Exercises = lazy(() => import('./pages/Exercises'))
const Raisonnement = lazy(() => import('./pages/Raisonnement'))
const Bilan = lazy(() => import('./pages/Bilan'))
const MesListes = lazy(() => import('./pages/MesListes'))
const Aide = lazy(() => import('./pages/Aide'))
const Corrections = lazy(() => import('./pages/Corrections'))
const Qcm = lazy(() => import('./pages/Qcm'))
const Flashcards = lazy(() => import('./pages/Flashcards'))
const Revisions = lazy(() => import('./pages/Revisions'))
const Analyse = lazy(() => import('./pages/Analyse'))
const Progression = lazy(() => import('./pages/Progression'))
const Chapter = lazy(() => import('./pages/Chapter'))
const Fiche = lazy(() => import('./pages/Fiche'))
const Studio = lazy(() => import('./pages/Studio'))
const Bac = lazy(() => import('./pages/Bac'))
const ExamRoom = lazy(() => import('./pages/Bac').then((m) => ({ default: m.ExamRoom })))
const ExamResults = lazy(() => import('./pages/Bac').then((m) => ({ default: m.ExamResults })))
const VirtualClasses = lazy(() => import('./pages/VirtualClasses'))
const Notebook = lazy(() => import('./pages/Notebook'))
const Planning = lazy(() => import('./pages/Planning'))
const Documents = lazy(() => import('./pages/Documents'))
const AdminBacExams = lazy(() => import('./pages/admin/BacExams'))
const ResourceMap = lazy(() => import('./pages/ResourceMap'))
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'))
const AdminDocuments = lazy(() => import('./pages/admin/Documents'))
const AdminDocument = lazy(() => import('./pages/admin/DocumentDetail'))
const AdminCurriculum = lazy(() => import('./pages/admin/Curriculum'))
const AdminTerms = lazy(() => import('./pages/admin/Terms'))
const AdminLibrary = lazy(() => import('./pages/admin/Library'))
const AdminAi = lazy(() => import('./pages/admin/AiSettings'))
const AdminUsers = lazy(() => import('./pages/admin/Users'))
const AdminAudit = lazy(() => import('./pages/admin/Audit'))
const Profile = lazy(() => import('./pages/Profile'))
const ProfileView = lazy(() => import('./pages/ProfileView'))
const Messages = lazy(() => import('./pages/Messages'))
const ClassesHome = lazy(() => import('./pages/Classes').then((m) => ({ default: m.ClassesHome })))
const ClassPage = lazy(() => import('./pages/Classes').then((m) => ({ default: m.ClassPage })))
const AssignmentPage = lazy(() => import('./pages/Assignment'))
const Tools = lazy(() => import('./pages/Tools'))
const Manips = lazy(() => import('./pages/Manips'))
const Controle = lazy(() => import('./pages/Controle'))
const Atelier = lazy(() => import('./pages/Atelier'))
const Objectifs = lazy(() => import('./pages/Objectifs'))
const hub = (name) => lazy(() => import('./pages/Hubs').then((m) => ({ default: m[name] })))
const ApprendreHub = hub('ApprendreHub')
const EntrainementHub = hub('EntrainementHub')
const BacHub = hub('BacHub')
const AtelierHub = hub('AtelierHub')
const MonEspace = hub('MonEspace')
const LaboHome = lazy(() => import('./pages/Labo').then((m) => ({ default: m.LaboHome })))
const Protocols = lazy(() => import('./pages/Labo').then((m) => ({ default: m.Protocols })))
const Results = lazy(() => import('./pages/Labo').then((m) => ({ default: m.Results })))
const AtelierTool = lazy(() => import('./pages/atelier/AtelierTool'))
const AdminAppearance = lazy(() => import('./pages/admin/Appearance'))
const AuthPages = import('./pages/auth/AuthPages')
const LoginPage = lazy(() => AuthPages.then((m) => ({ default: m.LoginPage })))
const RegisterPage = lazy(() => AuthPages.then((m) => ({ default: m.RegisterPage })))
const ForgotPage = lazy(() => AuthPages.then((m) => ({ default: m.ForgotPage })))
const ResetPage = lazy(() => AuthPages.then((m) => ({ default: m.ResetPage })))
const VerifyEmailPage = lazy(() => AuthPages.then((m) => ({ default: m.VerifyEmailPage })))
const VerifyCertificatePage = lazy(() => AuthPages.then((m) => ({ default: m.VerifyCertificatePage })))
const Attestations = lazy(() => import('./pages/Attestations'))
const AdminAnalytics = lazy(() => import('./pages/admin/Analytics'))
const AdminSecurity = lazy(() => import('./pages/admin/Security'))
const AdminAnnouncements = lazy(() => import('./pages/admin/Announcements'))
const AdminVideos = lazy(() => import('./pages/admin/Videos'))
const AdminPoints = lazy(() => import('./pages/admin/Points'))
const ControlCenter = lazy(() => import('./pages/admin/ControlCenter'))
const AdminIntegrations = lazy(() => import('./pages/admin/Integrations'))
const AdminImport = lazy(() => import('./pages/admin/ImportExport'))
const AdminBackups = lazy(() => import('./pages/admin/Backups'))
const AdminSystem = lazy(() => import('./pages/admin/System'))
const AdminModules = lazy(() => import('./pages/admin/Modules'))
const AdminSubjects = lazy(() => import('./pages/admin/Subjects'))
const AdminSupport = lazy(() => import('./pages/admin/Support'))
// v13
const PdfReader = lazy(() => import('./pages/PdfReader'))
const SearchPage = lazy(() => import('./pages/Search'))
const MyLibrary = lazy(() => import('./pages/MyLibrary'))
const Philosophy = lazy(() => import('./pages/Philosophy'))
const ExamPapers = lazy(() => import('./pages/ExamPapers'))
const ExamPaperPage = lazy(() => import('./pages/ExamPapers').then((m) => ({ default: m.ExamPaperPage })))
const ExamPrint = lazy(() => import('./pages/ExamPrint'))
const LessonPrint = lazy(() => import('./pages/LessonPrint'))
const V13Overview = lazy(() => import('./pages/admin/v13/Overview'))
const V13Analytics = lazy(() => import('./pages/admin/v13/AnalyticsCenter'))
const V13Reports = lazy(() => import('./pages/admin/v13/Reports'))
const V13Roles = lazy(() => import('./pages/admin/v13/Roles'))
const V13PdfLibrary = lazy(() => import('./pages/admin/v13/PdfLibrary'))
const V13ExamDesigner = lazy(() => import('./pages/admin/v13/ExamDesigner'))
const V13LessonGen = lazy(() => import('./pages/admin/v13/LessonGenerator'))
const V13AiCenter = lazy(() => import('./pages/admin/v13/AiCenter'))
const V13SiteSettings = lazy(() => import('./pages/admin/v13/SiteSettings'))
const V13Structure = lazy(() => import('./pages/admin/v13/Structure'))
const V13PhiloAdmin = lazy(() => import('./pages/admin/v13/PhiloAdmin'))
const V13Studio = lazy(() => import('./pages/admin/v13/Studio'))
const Guard = lazy(() => import('./pages/admin/AdminLayout').then((m) => ({ default: m.RequirePermission })))

function NotFound() {
  return (
    <div className="empty" style={{ margin: '4rem auto', maxWidth: 480 }}>
      <span className="empty-icon">🔭</span>
      <p>Page introuvable.</p>
      <Link to="/" className="btn btn-sm">Retour à l’accueil</Link>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<div style={{ padding: '2rem' }}><Loading /></div>}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/connexion" element={<LoginPage />} />
          <Route path="/inscription" element={<RegisterPage />} />
          <Route path="/mot-de-passe-oublie" element={<ForgotPage />} />
          <Route path="/reinitialiser" element={<ResetPage />} />
          <Route path="/verifier-email" element={<VerifyEmailPage />} />
          <Route path="/attestation/:code" element={<VerifyCertificatePage />} />
          <Route path="/imprimer/examen/:id" element={<ExamPrint />} />
          <Route path="/imprimer/lecon/:id" element={<LessonPrint />} />
          <Route path="/app" element={<AppLayout />}>
            <Route index element={<Home />} />
            <Route path="assistant" element={<Assistant />} />
            <Route path="messages" element={<Messages />} />
            <Route path="messages/:roomId" element={<Messages />} />
            <Route path="classes" element={<ClassesHome />} />
            <Route path="classes/:id" element={<ClassPage />} />
            <Route path="classes/:id/direct/:sid" element={<LiveClass />} />
            <Route path="devoirs/:id" element={<AssignmentPage />} />
            <Route path="outils" element={<Tools />} />
            <Route path="controle" element={<Controle />} />
            <Route path="atelier" element={<Atelier />} />
            <Route path="objectifs" element={<Objectifs />} />
            <Route path="programme" element={<Programme />} />
            <Route path="matieres" element={<SubjectsHub />} />
            <Route path="matieres/:slug" element={<SubjectDashboard />} />
            <Route path="cours" element={<Courses />} />
            <Route path="cours/:id" element={<Lesson />} />
            <Route path="dictionnaire" element={<Dictionary />} />
            <Route path="laboratoire" element={<LaboHome />} />
            <Route path="laboratoire/3d" element={<Lab />} />
            <Route path="laboratoire/protocoles" element={<Protocols />} />
            <Route path="laboratoire/resultats" element={<Results />} />
            <Route path="apprendre" element={<ApprendreHub />} />
            <Route path="entrainement" element={<EntrainementHub />} />
            <Route path="espace-bac" element={<BacHub />} />
            <Route path="atelier-scientifique" element={<AtelierHub />} />
            <Route path="atelier-scientifique/:tool" element={<AtelierTool />} />
            <Route path="mon-espace" element={<MonEspace />} />
            <Route path="manipulations" element={<Manips />} />
            <Route path="parametres" element={<Settings />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="appels" element={<Calls />} />
            <Route path="tableaux" element={<Boards />} />
            <Route path="videos" element={<Videos />} />
            <Route path="videos/:id" element={<VideoWatch />} />
            <Route path="points" element={<Points />} />
            <Route path="enseignant" element={<Guard perm="teaching.dashboard"><TeacherDashboard /></Guard>} />
            <Route path="tableaux/:id" element={<BoardPage />} />
            <Route path="profil" element={<Profile />} />
            <Route path="u/:username" element={<ProfileView />} />
            <Route path="exercices" element={<Exercises />} />
            <Route path="raisonnement" element={<Raisonnement />} />
            <Route path="bilan" element={<Bilan />} />
            <Route path="mes-listes" element={<MesListes />} />
            <Route path="aide" element={<Aide />} />
            <Route path="attestations" element={<Attestations />} />
            <Route path="corrections" element={<Guard perm="teaching.dashboard"><Corrections /></Guard>} />
            <Route path="analyse" element={<Analyse />} />
            <Route path="revisions" element={<Revisions />} />
            <Route path="qcm" element={<Qcm />} />
            <Route path="flashcards" element={<Flashcards />} />
            <Route path="progression" element={<Progression />} />
            <Route path="chapitre/:id" element={<Chapter />} />
            <Route path="chapitre/:id/fiche" element={<Fiche />} />
            <Route path="animations" element={<Studio kind="animations" />} />
            <Route path="schemas" element={<Studio kind="schemas" />} />
            <Route path="simulations" element={<Studio kind="simulations" />} />
            <Route path="bac" element={<Bac />} />
            <Route path="bac/examen/:id" element={<ExamRoom />} />
            <Route path="bac/resultats" element={<ExamResults />} />
            <Route path="classes-virtuelles" element={<VirtualClasses />} />
            <Route path="carnet" element={<Notebook />} />
            <Route path="planning" element={<Planning />} />
            <Route path="documents" element={<Documents />} />
            <Route path="ressources" element={<ResourceMap />} />
            <Route path="lecteur/:id" element={<PdfReader />} />
            <Route path="recherche" element={<SearchPage />} />
            <Route path="ma-bibliotheque" element={<MyLibrary />} />
            <Route path="philosophie" element={<Philosophy />} />
            <Route path="philosophie/:tab" element={<Philosophy />} />
            <Route path="examens" element={<ExamPapers />} />
            <Route path="examens/:id" element={<ExamPaperPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDocuments />} />
            <Route path="documents/:id" element={<AdminDocument />} />
            <Route path="programme" element={<AdminCurriculum />} />
            <Route path="bibliotheque" element={<AdminLibrary />} />
            <Route path="archive-bac" element={<AdminBacExams />} />
            <Route path="dictionnaire" element={<AdminTerms />} />
            <Route path="apparence" element={<Guard perm="site.customize"><AdminAppearance /></Guard>} />
            <Route path="ia" element={<Guard perm="ai.configure"><AdminAi /></Guard>} />
            <Route path="integrations" element={<Guard perm="integrations.manage"><AdminIntegrations /></Guard>} />
            <Route path="import" element={<AdminImport />} />
            <Route path="utilisateurs" element={<Guard perm="users.view"><AdminUsers /></Guard>} />
            <Route path="journal" element={<Guard perm="audit.view"><AdminAudit /></Guard>} />
            <Route path="securite" element={<Guard perm="security.view"><AdminSecurity /></Guard>} />
            <Route path="annonces" element={<Guard perm="notifications.broadcast"><AdminAnnouncements /></Guard>} />
            <Route path="videos" element={<Guard perm="content.manage_all"><AdminVideos /></Guard>} />
            <Route path="points" element={<Guard perm="users.manage"><AdminPoints /></Guard>} />
            <Route path="centre" element={<Guard perm="users.view"><ControlCenter /></Guard>} />
            <Route path="sauvegardes" element={<Guard perm="system.backup"><AdminBackups /></Guard>} />
            <Route path="systeme" element={<Guard perm="system.manage"><AdminSystem /></Guard>} />
            <Route path="analyses" element={<Guard perm="users.view"><AdminAnalytics /></Guard>} />
            <Route path="modules" element={<Guard perm="system.manage"><AdminModules /></Guard>} />
            <Route path="matieres" element={<Guard perm="content.manage_all"><AdminSubjects /></Guard>} />
            <Route path="support" element={<Guard perm="support.manage"><AdminSupport /></Guard>} />
            <Route path="vue-ensemble" element={<Guard perm="users.view"><V13Overview /></Guard>} />
            <Route path="statistiques" element={<Guard perm="analytics.view"><V13Analytics /></Guard>} />
            <Route path="signalements" element={<Guard perm="reports.manage"><V13Reports /></Guard>} />
            <Route path="roles" element={<Guard perm="users.view"><V13Roles /></Guard>} />
            <Route path="bibliotheque-pdf" element={<Guard perm="content.manage_own"><V13PdfLibrary /></Guard>} />
            <Route path="examens" element={<Guard perm="exams.design"><V13ExamDesigner /></Guard>} />
            <Route path="generateur-lecons" element={<Guard perm="ai.generate"><V13LessonGen /></Guard>} />
            <Route path="centre-ia" element={<Guard perm="ai.configure"><V13AiCenter /></Guard>} />
            <Route path="parametres" element={<Guard perm="site.customize"><V13SiteSettings /></Guard>} />
            <Route path="structure" element={<Guard perm="content.manage_all"><V13Structure /></Guard>} />
            <Route path="philosophie" element={<Guard perm="philo.manage"><V13PhiloAdmin /></Guard>} />
            <Route path="studio" element={<Guard perm="content.manage_own"><V13Studio /></Guard>} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
