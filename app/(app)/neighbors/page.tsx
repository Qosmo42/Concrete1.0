// app/(app)/neighbors/page.tsx
"use client";

import { Users, UserPlus } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent } from "@/app/components/ui/card";

export default function NeighborsPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink-900 flex items-center gap-2">
            <Users className="size-6 text-zing-600" />
            همسایه‌ها
          </h1>
          <p className="text-sm text-ink-500 mt-1">
            با همسایه‌های ساختمان و محله خود آشنا شوید
          </p>
        </div>
        <Button className="bg-zing-300 text-ink-900 hover:bg-zing-400 shadow-zing font-bold">
          <UserPlus className="size-4" />
          دعوت همسایه
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="h-1 bg-gradient-to-l from-zing-300 via-zing-400 to-brand-400" />
        <CardContent className="py-16 text-center">
          <div className="mx-auto size-20 rounded-full bg-zing-200 text-brand-800 grid place-items-center mb-4 ring-1 ring-zing-400/50">
            <Users className="size-10" />
          </div>
          <h2 className="text-xl font-bold text-ink-900 mb-2">به‌زودی...</h2>
          <p className="text-sm text-ink-500 max-w-md mx-auto leading-relaxed">
            بخش همسایه‌ها در حال توسعه است. به‌زودی می‌تونید همسایه‌های
            خودتون رو بشناسید، با هم گفتگو کنید و در فعالیت‌های محله شرکت
            کنید.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}