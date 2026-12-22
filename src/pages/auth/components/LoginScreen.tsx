import { useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "../../../config/firebase";
import { useNavigate, Link } from "react-router-dom";
import "./Login.scss";

export default function LoginScreen() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault(); // Ngăn trình duyệt tải lại trang khi submit form
        try {   // Bắt đầu quá trình đăng nhập
            setLoading(true);   // Trạng thái đang xử lý
            await signInWithEmailAndPassword(auth, email, password);    // Gọi firebase xác thực, nếu đúng sẽ trả về user, nếu sai sẽ ném lỗi
            navigate("/");  // Điều hướng về trang chủ sau khi đăng nhập thành công
        } catch (err: unknown) {    // Xử lý lỗi đăng nhập
            console.error("Login Error:", err); 
            alert("Sai email hoặc mật khẩu");
        } finally { // Kết thúc quá trình đăng nhập, bất kể thành công hay thất bại
            setLoading(false);  // Tắt trạng thái đang xử lý để người dùng có thể thử lại nếu cần
        }
    };

    return (
        <div className="auth-container">
            <div className="auth-card">
                <h2 className="auth-title">Đăng nhập</h2>
                
                <form className="auth-form" onSubmit={handleLogin}>
                    <input
                        type="email"
                        placeholder="Email"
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
                        {loading ? "Đang xử lý..." : "Đăng nhập"}
                    </button>
                </form>

                <p className="auth-footer">
                    Chưa có tài khoản? <Link to="/signup">Đăng kí</Link>
                    <br />
                    Quên mật khẩu? <Link to="/forgotpass">Lấy lại ngay</Link>
                </p>
            </div>
        </div>
    );
}