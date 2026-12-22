import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "../config/firebase";
import { onAuthStateChanged } from "firebase/auth";

interface UserProfile {
    avatar?: string;
    favorites?: string[];
}

export function useUserProfile() {
    const [profile, setProfile] = useState<UserProfile | null>(null);

    useEffect(() => {
        let unsubProfile: (() => void) | undefined;

        const unsubAuth = onAuthStateChanged(auth, (user) => {
            // QUAN TRỌNG: Hủy lắng nghe profile cũ ngay lập tức khi user thay đổi hoặc đăng xuất
            if (unsubProfile) {
                unsubProfile();
                unsubProfile = undefined;
            }

            if (!user) {
                setProfile(null);
                return;
            }

            const ref = doc(db, "users", user.uid);
            unsubProfile = onSnapshot(
                ref, 
                (snap) => {
                    if (snap.exists()) {
                        setProfile(snap.data() as UserProfile);
                    } else {
                        setProfile(null);
                    }
                },
                (error) => {
                    // Bẫy lỗi ngầm nếu có để tránh bung lỗi đỏ ở console
                    console.error("Lỗi snapshot profile:", error);
                    setProfile(null);
                }
            );
        });

        return () => {
            unsubAuth();
            unsubProfile?.();
        };
    }, []);

    return profile;
}