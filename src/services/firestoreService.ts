import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { BOOTSTRAP_TEACHER_EMAIL } from '../constants/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  LeaderboardEntry,
  LearningProgress,
  UnlockedAchievement,
  UserProfile,
} from '../types';

export function emptyProgress(userId: string): LearningProgress {
  return {
    userId,
    completedStages: [],
    stageScores: {},
    wrongQuestionIds: [],
    answeredQuestionIds: [],
    correctQuestionIds: [],
    topicStats: {},
    updatedAt: new Date().toISOString(),
  };
}

export async function ensureUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  className?: string;
  emailVerified: boolean;
}): Promise<UserProfile> {
  const path = `users/${params.uid}`;
  const ref = doc(db, 'users', params.uid);

  const isBootstrapTeacher =
    params.emailVerified && params.email.toLowerCase() === BOOTSTRAP_TEACHER_EMAIL.toLowerCase();

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      // Ensure bootstrap admin always has teacher role reflected
      if (isBootstrapTeacher && data.role !== 'teacher') {
        const updated: UserProfile = {
          ...data,
          role: 'teacher',
          updatedAt: new Date().toISOString(),
        };
        await setDoc(ref, updated, { merge: true });
        return updated;
      }
      return data;
    }

    const now = new Date().toISOString();
    const profile: UserProfile = {
      uid: params.uid,
      email: params.email.slice(0, 200),
      displayName: (params.displayName || params.email.split('@')[0] || 'Học sinh').slice(0, 100),
      role: isBootstrapTeacher ? 'teacher' : 'student',
      className: (params.className || '').slice(0, 40),
      photoURL: (params.photoURL || '').slice(0, 500),
      xp: 0,
      streak: 0,
      lastActiveDate: '',
      totalCompleted: 0,
      correctCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(ref, profile);

    await syncLeaderboardEntry(profile);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserStats(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'className' | 'xp' | 'streak' | 'lastActiveDate' | 'totalCompleted' | 'correctCount'>>,
  fullProfileForBoard?: UserProfile,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload = {
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    await updateDoc(doc(db, 'users', uid), payload);
    if (fullProfileForBoard) {
      await syncLeaderboardEntry({ ...fullProfileForBoard, ...payload });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncLeaderboardEntry(profile: UserProfile): Promise<void> {
  const path = `leaderboard/${profile.uid}`;
  const entry: LeaderboardEntry = {
    uid: profile.uid,
    displayName: profile.displayName.slice(0, 100),
    className: (profile.className || '').slice(0, 40),
    xp: Math.max(0, profile.xp),
    streak: Math.max(0, profile.streak),
    totalCompleted: Math.max(0, profile.totalCompleted),
    correctCount: Math.max(0, profile.correctCount),
    updatedAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'leaderboard', profile.uid), entry);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard';
  try {
    const q = query(collection(db, path), orderBy('xp', 'desc'), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as LeaderboardEntry);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchLearningProgress(uid: string): Promise<LearningProgress> {
  const path = `learningProgress/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'learningProgress', uid));
    if (!snap.exists()) {
      const initial = emptyProgress(uid);
      await setDoc(doc(db, 'learningProgress', uid), initial);
      return initial;
    }
    return snap.data() as LearningProgress;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveLearningProgress(progress: LearningProgress): Promise<void> {
  const path = `learningProgress/${progress.userId}`;
  try {
    const payload: LearningProgress = {
      userId: progress.userId,
      completedStages: progress.completedStages.slice(0, 50),
      stageScores: progress.stageScores || {},
      wrongQuestionIds: Array.from(new Set(progress.wrongQuestionIds)).slice(0, 200),
      answeredQuestionIds: Array.from(new Set(progress.answeredQuestionIds)).slice(0, 500),
      correctQuestionIds: Array.from(new Set(progress.correctQuestionIds)).slice(0, 500),
      topicStats: progress.topicStats || {},
      updatedAt: new Date().toISOString(),
    };
    await setDoc(doc(db, 'learningProgress', progress.userId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchAchievements(uid: string): Promise<UnlockedAchievement[]> {
  const path = `achievements/${uid}/badges`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(30)));
    return snap.docs.map((d) => d.data() as UnlockedAchievement);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function unlockAchievement(uid: string, badgeId: string, title: string): Promise<void> {
  const path = `achievements/${uid}/badges/${badgeId}`;
  try {
    await setDoc(doc(db, 'achievements', uid, 'badges', badgeId), {
      badgeId,
      userId: uid,
      title: title.slice(0, 100),
      unlockedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
