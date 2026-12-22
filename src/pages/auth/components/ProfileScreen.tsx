import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import type { User } from "firebase/auth";
import { auth } from "../../../config/firebase";
import { useNavigate } from "react-router-dom";
import { doc, setDoc } from "firebase/firestore";
import { db } from "../../../config/firebase";
import "./ProfileScreen.scss";
import { useUserProfile } from "../../../hooks/useUserProfile";
import { useStatusBar } from "../../../hooks/useStatusBar";
import { CustomAlert } from "../../../components/Alert/CustomAlert";
import promotionData from "../../../data/promotion.json";

export default function Profile() {
    useStatusBar('light', '#ffffff');
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true);
    const navigate = useNavigate();
    const profile = useUserProfile();

    const [modalInfo, setModalInfo] = useState<{ isOpen: boolean; message: string }>({
        isOpen: false,
        message: "",
    });

    const promotionsList = promotionData?.data?.json?.data?.promotions || [];
    const voucherCount = promotionsList.length;

    const uploadAvatar = async () => {
        const url = prompt("Nhập link ảnh avatar");
        if (!url || !auth.currentUser) return;

        const userRef = doc(db, "users", auth.currentUser.uid);
        await setDoc(userRef, { avatar: url }, { merge: true });
    };

    useEffect(() => {
        const unsub = onAuthStateChanged(auth, (u) => {
            setUser(u);
            setLoading(false);
        });
        return () => unsub();
    }, []);

    const handleLogout = async () => {
        try {
            await signOut(auth);
            setModalInfo({ isOpen: true, message: "Đăng xuất thành công!" });
        } catch (error) {
            console.error("Lỗi đăng xuất:", error);
        }
    };

    if (loading) {
        return <div className="loading-container">Đang tải...</div>;
    }

    return (
        <div className="profile-page">
            {/* Header */}
            <div className="profile-header">
                <div
                    className="avatar"
                    onClick={user ? uploadAvatar : undefined}
                    style={{
                        backgroundImage: profile?.avatar
                            ? `url(${profile.avatar})`
                            : undefined,
                        cursor: user ? "pointer" : "default",
                    }}
                />

                <div>
                    {user ? (
                        <>
                            <h3 className="user-name">{user.email}</h3>
                            <p className="user-status">Tài khoản đã đăng nhập</p>
                        </>
                    ) : (
                        <>
                            <h3
                                className="login-text"
                                onClick={() => navigate("/login")}
                            >
                                Đăng nhập hoặc Đăng ký
                            </h3>
                            <p>Đăng nhập để nhận ưu đãi</p>
                        </>
                    )}
                </div>
            </div>

            {/* Mã giảm giá */}
            <div className="card">
                <div
                    className="menu-item voucher-menu-item"
                    onClick={() => navigate("/vouchers")}
                >
                    <span>Mã ưu đãi</span>
                    <div className="voucher-right">
                        <span className="voucher-count">{voucherCount}</span>
                        <span className="arrow">›</span>
                    </div>
                </div>
            </div>

            {/* Menu */}
            <div className="card">
                <MenuItem
                    label="Đơn hàng"
                    onClick={() => navigate("/tickets")}
                />
                <MenuItem
                    label="Thông tin thường dùng"
                    onClick={() => navigate("/passenger-info")}
                />
            </div>

            <div className="card">
                <MenuItem label="Trợ giúp" />
                <MenuItem label="Đánh giá ứng dụng" />
                <MenuItem label="Cài đặt" />
            </div>

            {/* Nút Đăng xuất / Đăng nhập sử dụng hoàn toàn bằng SCSS class */}
            <div className="action-container" style={{ marginTop: "20px" }}>
                {user ? (
                    <button className="logout-btn" onClick={handleLogout}>
                        Đăng xuất
                    </button>
                ) : (
                    <button className="login-btn" onClick={() => navigate("/login")}>
                        Đăng nhập ngay
                    </button>
                )}
            </div>

            {/* Popup thông báo chung */}
            <CustomAlert
                isOpen={modalInfo.isOpen}
                message={modalInfo.message}
                onClose={() => setModalInfo({ isOpen: false, message: "" })}
            />
        </div>
    );
}

function MenuItem({ label, onClick }: { label: string; onClick?: () => void }) {
    return (
        <div
            className="menu-item"
            onClick={onClick}
            style={{ cursor: onClick ? "pointer" : "default" }}
        >
            <span>{label}</span>
            <span>›</span>
        </div>
    );
}