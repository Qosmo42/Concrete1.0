import { useState, useEffect } from "react";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth } from "../../../config/firebase";
import { Link } from "react-router-dom";
import "./Login.scss";

export default function ForgotPasswordScreen() {
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [countdown, setCountdown] = useState(0);

    // Xử lý đếm ngược thời gian cho nút gửi lại
    useEffect(() => {
        if (countdown <= 0) return;

        const timer = setInterval(() => {
            setCountdown((prev) => {
                if (prev <= 1) {
                    clearInterval(timer);
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);

        return () => clearInterval(timer);
    }, [countdown]);

    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            setLoading(true);
            setMessage("");

            // Gửi link đặt lại mật khẩu chuẩn của Firebase về email
            await sendPasswordResetEmail(auth, email);

            setMessage("Nếu email này đã được đăng ký, chúng tôi đã gửi link khôi phục. Vui lòng kiểm tra hộp thư đến hoặc mục Spam (Thư rác)!");
            setCountdown(60); // Khóa nút gửi lại trong 60 giây
        } catch (err: unknown) {
            console.error("Reset Password Error:", err);
            alert("Có lỗi xảy ra hoặc email không tồn tại trong hệ thống.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-container">
            <div className="auth-card">
                <h2 className="auth-title">Khôi phục mật khẩu</h2>

                <form className="auth-form" onSubmit={handleResetPassword}>
                    <input
                        type="email"
                        placeholder="Nhập email của bạn"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                    />

                    {message && (
                        <p style={{ color: "green", fontSize: "14px", margin: "8px 0", textAlign: "center", lineHeight: "1.4" }}>
                            {message}
                        </p>
                    )}

                    <button type="submit" disabled={loading || countdown > 0}>
                        {countdown > 0
                            ? `Gửi lại link sau (${countdown}s)`
                            : loading ? "Đang gửi..." : "Gửi link khôi phục"}
                    </button>
                </form>

                <p className="auth-footer" style={{ marginTop: "15px" }}>
                    Đã có tài khoản? <Link to="/login">Đăng nhập</Link>
                    <br />
                    Chưa có tài khoản? <Link to="/signup">Đăng ký</Link>
                </p>
            </div>
        </div>
    );
}