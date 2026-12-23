import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { MessagesView } from "@/components/messages/messages-view";

export const metadata: Metadata = {
  title: "Messages — ShopAI",
};

export default function MessagesPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto grid max-w-7xl gap-4 px-4 py-10 sm:px-6 lg:grid-cols-[280px_1fr] lg:px-8">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-[480px] w-full" />
        </div>
      }
    >
      <MessagesView />
    </Suspense>
  );
}
