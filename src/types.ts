export type PageId = 'home' | 'diniyiat' | 'qirat' | 'result' | 'form';

export type ClassLevel = 'Beginner' | 'Intermediate' | 'Senior' | 'Open';

export interface DiniyiatClass {
  id: string;
  title: string;
  level: ClassLevel;
  days: string;
  startTime: string;
  endTime: string;
  instructor: string;
  venue: string;
  notes: string;
  createdAt: string;
}

export type RecitationCategory = 'Qirat' | 'Manqabat' | 'Naat' | 'Hamd' | 'Other';

export interface QiratManqabatEntry {
  id: string;
  title: string;
  category: RecitationCategory;
  reciter: string;
  eventName: string;
  date: string;
  mentor: string;
  mediaUrl: string;
  notes: string;
  createdAt: string;
}

export interface SubjectMark {
  id: string;
  subject: string;
  obtained: number;
  total: number;
}

export interface StudentResult {
  id: string;
  rollNo: string;
  studentName: string;
  fatherOrGuardianName: string;
  groupClass: string;
  term: string;
  examDate: string;
  subjects: SubjectMark[];
  remarks: string;
  status: 'Published' | 'Draft';
  createdAt: string;
}

export interface NoticeItem {
  id: string;
  title: string;
  date: string;
  body: string;
  createdAt: string;
}

export interface StudentRegistration {
  id: string;
  studentName: string;
  fatherOrGuardianName: string;
  dateOfBirth: string;
  level: ClassLevel;
  programs: string[];
  rollNo: string;
  contactPhone: string;
  email: string;
  address: string;
  school: string;
  emergencyContact: string;
  notes: string;
  submittedAt: string;
}

export interface GroupInfo {
  registrationNumber: string;
  meetingLocation: string;
  coordinatorName: string;
  contactPhone: string;
  contactEmail: string;
  meetingSchedule: string;
}

export interface AppDataState {
  classes: DiniyiatClass[];
  recitations: QiratManqabatEntry[];
  results: StudentResult[];
  notices: NoticeItem[];
  registrations: StudentRegistration[];
  googleFormUrl: string;
  groupInfo: GroupInfo;
}
