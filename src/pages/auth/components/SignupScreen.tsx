import { useState } from "react";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { auth, db } from "../../../config/firebase";
import { useNavigate, Link } from "react-router-dom";
import { doc, setDoc } from "firebase/firestore";

import "./Login.scss";

export default function SignupScreen() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();

    const validateEmail = (email: string) => {
        return String(email)
            .toLowerCase()
            .match(/^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/);
    };

    const handleSignup = async (e: React.FormEvent) => {
        e.preventDefault(); // Ngăn trang reload khi submit form

        if (!email || !password) {
            alert("Vui lòng nhập đầy đủ email và mật khẩu");
            return;
        }

        if (!validateEmail(email)) {
            alert("Định dạng email không hợp lệ.");
            return;
        }

        try {
            setLoading(true);
            const res = await createUserWithEmailAndPassword(auth, email, password);    // Tạo tài khoản mới với Firebase
            // Nếu thành công sẽ trả về đối tượng chứa thông tin người dùng (uid)
            await setDoc(doc(db, "user", res.user.uid), {   // Tạo một tài liệu mới trong Firestore với uid của người dùng làm id tài liệu
                email,
                avatar: "",
                favorites: [],
            });
            navigate("/");
        } catch (err: unknown) {
            const firebaseError = err as { code?: string; message?: string };

            console.error(firebaseError.code);

            switch (firebaseError.code) {
                case "auth/email-already-in-use":
                    alert("Email này đã được đăng kí.");
                    break;
                case "auth/weak-password":
                    alert("Mật khẩu quá yếu (tối thiểu 6 ký tự).");
                    break;
                default:
                    alert("Đã có lỗi xảy ra: " + (firebaseError.message || "Lỗi không xác định"));
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-container">
            <div className="auth-card">
                <h2 className="auth-title">Đăng ký</h2>

                <form className="auth-form" onSubmit={handleSignup}>
                    <input
                        placeholder="Email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                    />

                    <input
                        type="password"
                        placeholder="Mật khẩu"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                    />

                    <button type="submit" disabled={loading}>
                        {loading ? "Đang xử lý ..." : "Đăng ký"}
                    </button>
                </form>

                <p className="auth-footer">
                    Đã có tài khoản? <Link to="/login">Đăng nhập</Link>
                </p>
            </div>
        </div>
    );
}