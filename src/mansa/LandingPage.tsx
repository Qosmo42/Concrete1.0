import { useNavigate } from "@tanstack/react-router";
import { useAuth } from "./context/AuthContext";
import { Header } from "./components/Header";
import { HeroSection } from "./components/HeroSection";
import { BuildNextCarousel } from "./components/BuildNextCarousel";
import { ReviewsSection } from "./components/ReviewsSection";
import { FaqSection } from "./components/FaqSection";
import { Footer } from "./components/Footer";
import { UiArcShowcase } from "./components/UiArcShowcase";
import { markAppNavigationIntent } from "./utils/navigationState";

export default function LandingPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const openLogin = () => {
    if (user) {
      markAppNavigationIntent();
      void navigate({ to: "/app" });
    } else {
      void navigate({ to: "/login", search: { mode: "login" } });
    }
  };

  const openSignup = () => {
    if (user) {
      markAppNavigationIntent();
      void navigate({ to: "/app" });
    } else {
      void navigate({ to: "/login", search: { mode: "signup" } });
    }
  };

  const stayOnHome = () => {
    document.getElementById("home")?.scrollIntoView?.({ behavior: "smooth" });
  };

  return (
    <div
      id="home"
      className="afhub-home min-h-screen bg-store-background text-store-foreground flex flex-col font-sans"
    >
      <Header
        onOpenMarketplace={() =>
          document.getElementById("marketplace")?.scrollIntoView({ behavior: "smooth" })
        }
        onOpenDocs={() => window.open("/documentation", "_blank")}
        onOpenLogin={openLogin}
        onOpenSignup={openSignup}
      />
      <main className="flex-1 flex flex-col w-full" aria-label="Accueil afhub">
        <HeroSection onOpenLogin={openLogin} lang="fr" />
        <UiArcShowcase onOpenStudio={stayOnHome} />
        <BuildNextCarousel onSelectCategory={stayOnHome} onOpenStudio={stayOnHome} lang="fr" />
        <ReviewsSection />
        <FaqSection onOpenStudio={stayOnHome} lang="fr" />
        <Footer onOpenStudio={stayOnHome} lang="fr" />
      </main>
    </div>
  );
}
