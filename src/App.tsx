import { useEffect, useState } from 'react';
import type {
  AppDataState,
  DiniyiatClass,
  GroupInfo,
  NoticeItem,
  PageId,
  QiratManqabatEntry,
  StudentRegistration,
  StudentResult,
} from './types';
import { EMPTY_DATA_STATE, EMPTY_GROUP_INFO, loadAppData, saveAppData } from './store';
import { Header } from './components/Header';
import { HomePage } from './components/HomePage';
import { DiniyiatPage } from './components/DiniyiatPage';
import { QiratPage } from './components/QiratPage';
import { ResultPage } from './components/ResultPage';
import { StudentFormPage } from './components/StudentFormPage';
import { DataDrawer } from './components/DataDrawer';

function readInitialPage(): PageId {
  const hash = window.location.hash.replace('#', '').toLowerCase();
  if (hash === 'diniyiat' || hash === 'diniyiat-classes') return 'diniyiat';
  if (hash === 'qirat' || hash === 'qirat-manqabat') return 'qirat';
  if (hash === 'result' || hash === 'results') return 'result';
  if (hash === 'form' || hash === 'student-form') return 'form';
  return 'home';
}

function upsertById<T extends { id: string }>(list: T[], item: T): T[] {
  const exists = list.some((entry) => entry.id === item.id);
  if (exists) {
    return list.map((entry) => (entry.id === item.id ? item : entry));
  }
  return [item, ...list];
}

export default function App() {
  const [activePage, setActivePage] = useState<PageId>(readInitialPage);
  const [data, setData] = useState<AppDataState>(() => loadAppData());
  const [dataDrawerOpen, setDataDrawerOpen] = useState(false);

  useEffect(() => {
    saveAppData(data);
  }, [data]);

  useEffect(() => {
    const onHashChange = () => setActivePage(readInitialPage());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateTo = (page: PageId) => {
    setActivePage(page);
    window.location.hash = page === 'home' ? '' : page;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveClass = (item: DiniyiatClass) => {
    setData((prev) => ({ ...prev, classes: upsertById(prev.classes, item) }));
  };

  const handleDeleteClass = (id: string) => {
    setData((prev) => ({ ...prev, classes: prev.classes.filter((c) => c.id !== id) }));
  };

  const handleSaveEntry = (entry: QiratManqabatEntry) => {
    setData((prev) => ({ ...prev, recitations: upsertById(prev.recitations, entry) }));
  };

  const handleDeleteEntry = (id: string) => {
    setData((prev) => ({ ...prev, recitations: prev.recitations.filter((e) => e.id !== id) }));
  };

  const handleSaveResult = (result: StudentResult) => {
    setData((prev) => ({ ...prev, results: upsertById(prev.results, result) }));
  };

  const handleDeleteResult = (id: string) => {
    setData((prev) => ({ ...prev, results: prev.results.filter((r) => r.id !== id) }));
  };

  const handleSaveNotice = (notice: NoticeItem) => {
    setData((prev) => ({ ...prev, notices: upsertById(prev.notices, notice) }));
  };

  const handleDeleteNotice = (id: string) => {
    setData((prev) => ({ ...prev, notices: prev.notices.filter((n) => n.id !== id) }));
  };

  const handleSaveGroupInfo = (info: GroupInfo) => {
    setData((prev) => ({ ...prev, groupInfo: info }));
  };

  const handleAddRegistration = (reg: StudentRegistration) => {
    setData((prev) => ({ ...prev, registrations: [reg, ...prev.registrations] }));
  };

  const handleDeleteRegistration = (id: string) => {
    setData((prev) => ({
      ...prev,
      registrations: prev.registrations.filter((r) => r.id !== id),
    }));
  };

  const handleSaveGoogleFormUrl = (url: string) => {
    setData((prev) => ({ ...prev, googleFormUrl: url }));
  };

  const handleClearAll = () => {
    setData({ ...EMPTY_DATA_STATE, groupInfo: { ...EMPTY_GROUP_INFO } });
  };

  const publishedResultCount = data.results.filter((r) => r.status === 'Published').length;

  return (
    <div className="min-h-screen flex flex-col bg-[#073121] text-[#F5F1E8]">
      <Header
        activePage={activePage}
        onNavigate={navigateTo}
        onOpenDataDrawer={() => setDataDrawerOpen(true)}
      />

      <main className="flex-1">
        {activePage === 'home' ? (
          <HomePage
            classCount={data.classes.length}
            recitationCount={data.recitations.length}
            publishedResultCount={publishedResultCount}
            notices={data.notices}
            groupInfo={data.groupInfo}
            onNavigate={navigateTo}
            onSaveNotice={handleSaveNotice}
            onDeleteNotice={handleDeleteNotice}
            onSaveGroupInfo={handleSaveGroupInfo}
          />
        ) : null}

        {activePage === 'diniyiat' ? (
          <DiniyiatPage
            classes={data.classes}
            onSaveClass={handleSaveClass}
            onDeleteClass={handleDeleteClass}
          />
        ) : null}

        {activePage === 'qirat' ? (
          <QiratPage
            entries={data.recitations}
            onSaveEntry={handleSaveEntry}
            onDeleteEntry={handleDeleteEntry}
          />
        ) : null}

        {activePage === 'result' ? (
          <ResultPage
            results={data.results}
            groupInfo={data.groupInfo}
            onSaveResult={handleSaveResult}
            onDeleteResult={handleDeleteResult}
          />
        ) : null}

        {activePage === 'form' ? (
          <StudentFormPage
            googleFormUrl={data.googleFormUrl}
            registrations={data.registrations}
            onSaveGoogleFormUrl={handleSaveGoogleFormUrl}
            onAddRegistration={handleAddRegistration}
            onDeleteRegistration={handleDeleteRegistration}
          />
        ) : null}
      </main>

      <footer className="no-print border-t border-[#F5F1E8]/15 bg-[#041E14]/60 mt-12">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#98B0A1]">
          <div className="space-y-1">
            <p className="font-display text-lg font-medium text-[#F5F1E8]">
              Fatmiyah Girl Scout (Open) Group (Regd.)
            </p>
            {data.groupInfo.registrationNumber ? (
              <p className="font-mono-tabular">Reg. No: {data.groupInfo.registrationNumber}</p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="hover:text-[#D5B16C] transition-colors cursor-pointer"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigateTo('diniyiat')}
              className="hover:text-[#D5B16C] transition-colors cursor-pointer"
            >
              Diniyiat Classes
            </button>
            <button
              type="button"
              onClick={() => navigateTo('qirat')}
              className="hover:text-[#D5B16C] transition-colors cursor-pointer"
            >
              Qirat &amp; Manqabat
            </button>
            <button
              type="button"
              onClick={() => navigateTo('result')}
              className="hover:text-[#D5B16C] transition-colors cursor-pointer"
            >
              Result
            </button>
            <button
              type="button"
              onClick={() => navigateTo('form')}
              className="hover:text-[#D5B16C] transition-colors cursor-pointer"
            >
              Student Form
            </button>
          </div>
        </div>
      </footer>

      <DataDrawer
        open={dataDrawerOpen}
        onClose={() => setDataDrawerOpen(false)}
        data={data}
        onImportData={setData}
        onClearAll={handleClearAll}
      />
    </div>
  );
}
