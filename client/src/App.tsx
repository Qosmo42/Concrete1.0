import NotFound from "./pages/NotFound";
import Home from "./pages/Home";
import ErrorBoundary from "./components/ErrorBoundary";

export default function App() {
  const isHome = window.location.pathname === "/" || window.location.pathname === "/index.html";
  return <ErrorBoundary>{isHome ? <Home /> : <NotFound />}</ErrorBoundary>;
}
