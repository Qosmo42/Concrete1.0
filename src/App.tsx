import { useRoute } from '@/lib/router';
import { useTheme } from '@/lib/theme';
import { useProgress } from '@/lib/progress';
import { AppHeader } from '@/components/layout/AppHeader';
import { BottomNav } from '@/components/layout/BottomNav';
import { AppFooter } from '@/components/layout/AppFooter';
import { HomePage } from '@/pages/HomePage';
import { ChapterPage } from '@/pages/ChapterPage';
import { ComparePage } from '@/pages/ComparePage';
import { LabPage } from '@/pages/LabPage';
import { SearchPage } from '@/pages/SearchPage';
import { QuizPage } from '@/pages/QuizPage';

export function App() {
  const route = useRoute();
  const { preference, resolved, cycleTheme } = useTheme();
  const { progress, toggleChapterRead, recordQuizScore } = useProgress();

  const isWide = route.page === 'compare' || route.page === 'lab';

  const renderPage = () => {
    switch (route.page) {
      case 'home':
      case 'chapters':
        return <HomePage progress={progress} />;
      case 'chapter':
        return (
          <ChapterPage
            chapterId={route.id}
            progress={progress}
            onToggleRead={toggleChapterRead}
          />
        );
      case 'compare':
        return <ComparePage scenarioId={route.scenarioId} />;
      case 'lab':
        return <LabPage scenarioId={route.scenarioId} />;
      case 'glossary':
        return <SearchPage initialTab="glossary" />;
      case 'sources':
        return <SearchPage initialTab="sources" />;
      case 'quiz':
        return (
          <QuizPage
            initialChapterId={route.chapterId}
            progress={progress}
            onRecordQuizScore={recordQuizScore}
          />
        );
    }
  };

  return (
    <div className="min-h-dvh bg-bg text-text">
      <AppHeader
        preference={preference}
        resolved={resolved}
        onCycleTheme={cycleTheme}
      />
      <main
        className={`mx-auto w-full px-4 pt-5 pb-20 ${
          isWide ? 'max-w-5xl' : 'max-w-2xl'
        }`}
      >
        {renderPage()}
        <AppFooter />
      </main>
      <BottomNav route={route} />
    </div>
  );
}
