"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CareDropDTO, ParentUserDTO, StudentUserDTO } from "@/lib/types";
import StudentPhone from "./StudentPhone";
import ParentPhone from "./ParentPhone";

interface LoginPortalProps {
  initialStudent: StudentUserDTO;
  initialParent: ParentUserDTO;
  initialDrop: CareDropDTO;
}

export default function LoginPortal({
  initialStudent,
  initialParent,
  initialDrop,
}: LoginPortalProps) {
  const [student, setStudent] = useState<StudentUserDTO>(initialStudent);
  const [parent, setParent] = useState<ParentUserDTO>(initialParent);
  const [drops, setDrops] = useState<CareDropDTO[]>([initialDrop]);
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2500);
  }

  function handleDropUpdated(updated: CareDropDTO) {
    setDrops((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-swiggy-charcoal hover:text-swiggy-orange transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Care-Drop Studio</span>
        </Link>
        <div className="font-display font-bold text-sm text-swiggy-charcoal">
          Swiggy Care-Drop • Login &amp; Family Verification
        </div>
        <span className="text-[11px] font-mono text-swiggy-emerald font-bold">
          Family Code: {student.familyCode}
        </span>
      </header>

      <main className="flex-1 max-w-[1100px] w-full mx-auto px-4 py-8 flex flex-wrap items-start justify-center gap-10">
        <div className="flex flex-col items-center">
          <span className="mb-3 px-3 py-1 rounded-full bg-swiggy-charcoal text-white text-[11px] font-bold tracking-wider uppercase">
            1. Student Verification
          </span>
          <StudentPhone
            student={student}
            parent={parent}
            drops={drops}
            builderDrop={drops[0]}
            forceLoginStep={!student.isStudentVerified}
            onAuthUpdated={(s, p) => {
              setStudent(s);
              setParent(p);
            }}
            onDropUpdated={handleDropUpdated}
            onTracesLogged={() => {}}
            onGoalSelected={async () => {}}
            onToast={showToast}
          />
        </div>

        <div className="flex flex-col items-center">
          <span className="mb-3 px-3 py-1 rounded-full bg-swiggy-emerald text-white text-[11px] font-bold tracking-wider uppercase">
            2. Parent OTP &amp; Family Linking
          </span>
          <ParentPhone
            parent={parent}
            linkedStudent={parent.linkedStudentId ? student : null}
            drops={drops}
            onParentAuthChange={setParent}
            onDropUpdated={handleDropUpdated}
            onDropCreated={(created) => setDrops((prev) => [created, ...prev])}
            onTracesLogged={() => {}}
            onToast={showToast}
          />
        </div>
      </main>

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-swiggy-charcoal text-white px-4 py-2.5 rounded-full shadow-xl text-xs font-semibold">
          {toast}
        </div>
      )}
    </div>
  );
}
