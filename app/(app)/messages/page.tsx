// app/(app)/messages/page.tsx
"use client";

import { MessageCircle, Send } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent } from "@/app/components/ui/card";

export default function MessagesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink-900 flex items-center gap-2">
          <MessageCircle className="size-6 text-zing-600" />
          پیام‌ها
        </h1>
        <p className="text-sm text-ink-500 mt-1">
          گفتگو با همسایه‌ها و مدیر ساختمان
        </p>
      </div>

      <Card className="overflow-hidden">
        <div className="h-1 bg-gradient-to-l from-zing-300 via-zing-400 to-brand-400" />
        <CardContent className="py-20 text-center">
          <div className="mx-auto size-20 rounded-full bg-zing-200 text-brand-800 grid place-items-center mb-4 ring-1 ring-zing-400/50">
            <MessageCircle className="size-10" />
          </div>
          <h2 className="text-xl font-bold text-ink-900 mb-2">
            هیچ پیامی نداری
          </h2>
          <p className="text-sm text-ink-500 max-w-md mx-auto mb-6 leading-relaxed">
            به‌زودی می‌تونی با همسایه‌ها گفتگو کنی، از مدیر ساختمان سوال
            بپرسی و اطلاعیه‌ها رو ببینی.
          </p>
          <Button
            variant="outline"
            className="border-zing-400/50 hover:bg-zing-50 hover:text-ink-900"
          >
            <Send className="size-4" />
            ارسال اولین پیام (به‌زودی)
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}