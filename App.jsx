import { useState } from 'react';
import { useApp } from './store.jsx';
import { DemoBar, Sidebar, Phone, Guide, Toast } from './shell.jsx';
import { Help } from './common.jsx';
import { Splash, SignIn, Forgot, Otp, First } from './Entry.jsx';
import { AdminDashboard, AdminClasses, AdminStudents, AdminProfile, AdminRules, AdminTeachers, AdminGuardians, AdminAttendance, AdminResults } from './Admin.jsx';
import { Today, Assignments, Create, Marking, TResults, TQueries, Extensions, MyClasses, TAttendance } from './Teacher.jsx';
import { SHome, SAssignments, Focus, SMarks, Review, SAttendance, SResults, SExtension } from './Student.jsx';
import { POverview, Approvals, PAttendance, PQueries, ResultsDay, Staff, Reports } from './Principal.jsx';
import { ROverview, RAttendance, RResults, RWork, RMessages, RCalendar } from './Parent.jsx';

// role → screen key → component. Every sidebar item and button lands on one of these.
const SCREENS = {
  admin: { dashboard: AdminDashboard, students: AdminStudents, profile: AdminProfile, teachers: AdminTeachers, guardians: AdminGuardians, classes: AdminClasses, attendance: AdminAttendance, rules: AdminRules, results: AdminResults, help: Help },
  teacher: { splash: Splash, signin: SignIn, forgot: Forgot, otp: Otp, first: First, today: Today, myclasses: MyClasses, attendance: TAttendance, assignments: Assignments, create: Create, marking: Marking, results: TResults, extensions: Extensions, queries: TQueries, help: Help },
  student: { home: SHome, assignments: SAssignments, focus: Focus, marks: SMarks, review: Review, attendance: SAttendance, results: SResults, extension: SExtension, help: Help },
  principal: { overview: POverview, approvals: Approvals, resultsday: ResultsDay, attendance: PAttendance, queries: PQueries, staff: Staff, reports: Reports, help: Help },
  parent: { overview: ROverview, attendance: RAttendance, work: RWork, results: RResults, messages: RMessages, calendar: RCalendar, help: Help },
};
const FULLSCREEN = { teacher: ['splash', 'signin', 'forgot', 'otp', 'first'], student: ['focus'] };

export default function App() {
  const { S } = useApp();
  const [guide, setGuide] = useState(false);
  const key = S.scr[S.role];
  const Screen = (SCREENS[S.role] || {})[key] || SCREENS[S.role][Object.keys(SCREENS[S.role])[0]];
  const full = (FULLSCREEN[S.role] || []).includes(key);
  return (
    <>
      <DemoBar guide={guide} setGuide={setGuide} />
      {full ? <Screen key={S.role + key} /> : (
        <div className="shell"><Sidebar /><main className="main"><Screen key={S.role + key} /></main></div>
      )}
      <Phone />
      {guide && <Guide onClose={() => setGuide(false)} />}
      <Toast />
    </>
  );
}
