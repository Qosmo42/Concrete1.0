import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { UserProfileView } from "@/mansa/components/common/UserProfileView";

export const Route = createFileRoute("/profile/$userId")({
  head: () => ({ meta: [
    { title: "Profil public — afhub" },
    { name: "description", content: "Découvrez le profil d'un créateur sur afhub." },
    { property: "og:title", content: "Profil public — afhub" },
    { property: "og:description", content: "Découvrez le profil d'un créateur sur afhub." },
    { property: "og:type", content: "profile" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: PublicProfileRoute,
});

function PublicProfileRoute() {
  const { userId } = Route.useParams();
  const navigate = useNavigate();
  return (
    <main className="min-h-screen bg-[#101114]">
      <UserProfileView
        userId={userId}
        onBack={() => void navigate({ to: "/" })}
      />
    </main>
  );
}
