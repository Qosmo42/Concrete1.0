import { EventPage } from "./pages/EventPage.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { NewEventPage } from "./pages/NewEventPage.tsx";
import { NotFoundPage } from "./pages/NotFoundPage.tsx";

// Four routes and full page loads between them, so no router dependency.
export function App() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const eventId = /^\/e\/([A-Za-z0-9]+)$/.exec(path)?.[1];
  if (eventId) return <EventPage eventId={eventId} />;
  if (path === "/") return <HomePage />;
  if (path === "/new") return <NewEventPage />;
  return <NotFoundPage />;
}
