import { useCallback, useState } from 'react';
import type { View } from './types';
import { Layout } from './components/Layout';
import { LaunchAnimation } from './components/LaunchAnimation';
import { Dashboard } from './pages/Dashboard';
import { Projects } from './pages/Projects';
import { Generator } from './pages/Generator';
import { GridStudio } from './pages/GridStudio';
import { Library } from './pages/Library';
import { PatternDetail } from './pages/PatternDetail';

interface GeneratorConfig {
  key: number;
  templateId?: string;
  stitchId?: string;
}

export default function App() {
  const [view, setView] = useState<View>('dashboard');
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [generatorConfig, setGeneratorConfig] = useState<GeneratorConfig>({ key: 0 });
  const [launchComplete, setLaunchComplete] = useState(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const completeLaunch = useCallback(() => setLaunchComplete(true), []);

  function openGenerator(templateId?: string, stitchId?: string) {
    setGeneratorConfig((current) => ({ key: current.key + 1, templateId, stitchId }));
    setView('generator');
  }

  function navigate(nextView: View) {
    if (nextView === 'generator') {
      setGeneratorConfig((current) => ({ key: current.key + 1 }));
    }
    setView(nextView);
  }

  function openProject(projectId: string) {
    setSelectedProjectId(projectId);
    setView('pattern');
  }

  let page;
  switch (view) {
    case 'projects':
      page = <Projects onNewPattern={() => openGenerator()} onOpenProject={openProject} />;
      break;
    case 'generator':
      page = <Generator key={generatorConfig.key} initialTemplateId={generatorConfig.templateId} initialStitchId={generatorConfig.stitchId} onCreated={openProject} onCancel={() => navigate('dashboard')} />;
      break;
    case 'grid':
      page = <GridStudio />;
      break;
    case 'library':
      page = <Library onUseStitch={(stitchId) => openGenerator(undefined, stitchId)} />;
      break;
    case 'pattern':
      page = <PatternDetail projectId={selectedProjectId} onBack={() => navigate('projects')} />;
      break;
    default:
      page = <Dashboard onNavigate={navigate} onOpenProject={openProject} onQuickGenerate={(templateId) => openGenerator(templateId)} />;
  }

  if (!launchComplete) {
    return <LaunchAnimation onComplete={completeLaunch} />;
  }

  return (
    <div className="app-opening">
      <Layout currentView={view} onNavigate={navigate} onNewPattern={() => openGenerator()}>
        {page}
      </Layout>
    </div>
  );
}
