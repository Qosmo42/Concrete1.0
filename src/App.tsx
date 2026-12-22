import { lazy, Suspense, useEffect } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import Lenis from 'lenis';
import { Toaster } from 'sonner';
import { AutoVistaAssistant } from './components/AutoVistaAssistant.tsx';
import { Footer } from './components/Footer.tsx';
import { Navbar } from './components/Navbar.tsx';
import { SHOWROOM_EASE } from './components/ui/motion.tsx';
import { RouterProvider, useRouter } from './lib/router.tsx';
import { VehicleMediaProvider } from './lib/vehicle-media.tsx';
import { HomePage } from './pages/HomePage.tsx';

const AdminPage = lazy(() => import('./pages/AdminPage.tsx').then((m) => ({ default: m.AdminPage })));
const CarDetailPage = lazy(() => import('./pages/CarDetailPage.tsx').then((m) => ({ default: m.CarDetailPage })));
const ChatPage = lazy(() => import('./pages/ChatPage.tsx').then((m) => ({ default: m.ChatPage })));
const ComparePage = lazy(() => import('./pages/ComparePage.tsx').then((m) => ({ default: m.ComparePage })));
const ContactPage = lazy(() => import('./pages/ContactPage.tsx').then((m) => ({ default: m.ContactPage })));
const FinancePage = lazy(() => import('./pages/FinancePage.tsx').then((m) => ({ default: m.FinancePage })));
const InventoryPage = lazy(() => import('./pages/InventoryPage.tsx').then((m) => ({ default: m.InventoryPage })));
const ServicesPage = lazy(() => import('./pages/ServicesPage.tsx').then((m) => ({ default: m.ServicesPage })));
const TestDrivePage = lazy(() => import('./pages/TestDrivePage.tsx').then((m) => ({ default: m.TestDrivePage })));

function RouteFallback() {
  return (
    <div
      className="min-h-[60vh] flex items-center justify-center bg-[#0B0B0F]"
      role="status"
      aria-label="Loading page"
    >
      <div className="h-8 w-8 rounded-full border-2 border-white/15 border-t-[#E11D2E] animate-spin" />
    </div>
  );
}

function SmoothScrollManager() {
  const { pathname } = useRouter();

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const lenis = new Lenis({
      duration: 1.05,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.5,
    });

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);

  return null;
}

function RouteView() {
  const { pathname } = useRouter();
  const normalized = pathname !== '/' && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;

  let page = <HomePage />;
  if (normalized === '/cars') page = <InventoryPage />;
  else if (normalized.startsWith('/cars/')) {
    const carId = decodeURIComponent(normalized.slice('/cars/'.length));
    page = <CarDetailPage carId={carId} />;
  } else if (normalized === '/compare') page = <ComparePage />;
  else if (normalized === '/test-drive') page = <TestDrivePage />;
  else if (normalized === '/finance') page = <FinancePage />;
  else if (normalized === '/services') page = <ServicesPage />;
  else if (normalized === '/chat') page = <ChatPage />;
  else if (normalized === '/contact') page = <ContactPage />;
  else if (normalized === '/admin') page = <AdminPage />;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={normalized}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.22, ease: SHOWROOM_EASE }}
      >
        <Suspense fallback={<RouteFallback />}>{page}</Suspense>
      </motion.div>
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <RouterProvider>
        <VehicleMediaProvider>
          <SmoothScrollManager />
          <div className="min-h-screen flex flex-col bg-[#0B0B0F] text-white font-sans overflow-x-clip">
            <Navbar />
            <main className="flex-1 min-w-0">
              <RouteView />
            </main>
            <Footer />
            <AutoVistaAssistant />
            <Toaster
              theme="dark"
              position="top-right"
              toastOptions={{
                style: {
                  background: '#121218',
                  border: '1px solid rgba(255,255,255,0.12)',
                  color: '#ffffff',
                },
              }}
            />
          </div>
        </VehicleMediaProvider>
      </RouterProvider>
    </MotionConfig>
  );
}
