import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { StoreProvider } from './context/StoreContext';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { CartDrawer } from './components/CartDrawer';
import { SearchModal } from './components/SearchModal';
import { QuickViewModal } from './components/QuickViewModal';
import { SupportWidget } from './components/SupportWidget';
import { HomePage } from './pages/HomePage';
import { CatalogPage } from './pages/CatalogPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { ReviewsPage } from './pages/ReviewsPage';
import { FindUsPage } from './pages/FindUsPage';
import { AboutPage } from './pages/AboutPage';
import { FaqPage } from './pages/FaqPage';
import { ContactPage } from './pages/ContactPage';
import { JournalPage } from './pages/JournalPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { PolicyPage } from './pages/PolicyPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <StoreProvider>
        <BrowserRouter>
          <ScrollToTop />
          <div className="min-h-screen flex flex-col bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] transition-colors">
            <a
              href="#main-content"
              className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:top-2 focus:left-2 focus:px-4 focus:py-2 focus:bg-[#47180e] focus:text-white focus:rounded-lg"
            >
              Skip to content
            </a>
            <Header />
            <main id="main-content" className="flex-1">
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/collections" element={<CatalogPage mode="occasions-hub" />} />
                <Route path="/collections/occasions" element={<CatalogPage mode="occasions-hub" />} />
                <Route path="/collections/:slug" element={<CatalogPage />} />
                <Route path="/products/:handle" element={<ProductDetailPage />} />
                <Route path="/pages/custom" element={<Navigate to="/collections/all" replace />} />
                <Route path="/pages/reviews" element={<ReviewsPage />} />
                <Route path="/pages/find-us" element={<FindUsPage />} />
                <Route path="/pages/about" element={<AboutPage />} />
                <Route path="/pages/faq" element={<FaqPage />} />
                <Route path="/pages/contact" element={<ContactPage />} />
                <Route path="/blogs/news" element={<JournalPage />} />
                <Route path="/blogs/news/:slug" element={<JournalPage />} />
                <Route path="/blogs/journal" element={<JournalPage />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/book" element={<CheckoutPage />} />
                <Route path="/policies/privacy-policy" element={<PolicyPage type="privacy" />} />
                <Route path="/policies/terms-of-service" element={<PolicyPage type="terms" />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </main>
            <Footer />
            <CartDrawer />
            <SearchModal />
            <QuickViewModal />
            <SupportWidget />
          </div>
        </BrowserRouter>
      </StoreProvider>
    </MotionConfig>
  );
}
