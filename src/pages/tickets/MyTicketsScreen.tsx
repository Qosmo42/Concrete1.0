import { useEffect, useState } from "react";
import { auth, db } from "../../config/firebase";
import { collection, query, where, orderBy, onSnapshot, updateDoc, doc } from "firebase/firestore";
import { useNavigate } from "react-router-dom";
import "./MyTicketsScreen.scss";
import TicketSkeleton from "./components/TicketSkeleton";
import { useStatusBar } from "../../hooks/useStatusBar";
import { CustomAlert } from "../../components/Alert/CustomAlert";
import backIcon from "../../assets/ic_back.svg";
import type { Ticket } from "../../types/Trip";

export default function MyTicketsScreen() {
    // Ép icon pin/sóng màu đen trên nền header trắng
    useStatusBar('light', '#ffffff');

    const [tickets, setTickets] = useState<Ticket[]>([]);
    const [displaySkeleton, setDisplaySkeleton] = useState(true);
    const navigate = useNavigate();

    // State quản lý CustomAlert thông báo chung
    const [modalInfo, setModalInfo] = useState<{ isOpen: boolean; message: string }>({
        isOpen: false,
        message: "",
    });

    // State quản lý việc xác nhận hủy vé (thay thế cho window.confirm)
    const [cancellingTicketId, setCancellingTicketId] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const showAlert = (message: string) => {
        setModalInfo({ isOpen: true, message });
    };

    useEffect(() => {
        const user = auth.currentUser;      // Kiểm tra người dùng đã đăng nhập hay chưa
        if (!user) {
            const timer = setTimeout(() => {
                setDisplaySkeleton(false);
            }, 0);
            return () => clearTimeout(timer);
        }

        // Delay nhẹ để tránh hiện tượng nháy skeleton khi mạng quá nhanh
        const delay = new Promise((resolve) => setTimeout(resolve, 800));

        const q = query(
            collection(db, "orders"),
            where("userId", "==", user.uid),
            orderBy("createdAt", "desc")
        );

        const unsubscribe = onSnapshot(q, async (snapshot) => {     // Nếu trạng thái vé thay đổi sẽ tự động cập nhật
            const ticketData = snapshot.docs.map((doc) => ({
                id: doc.id,
                ...doc.data(),
            })) as Ticket[];

            // Đợi delay xong mới cập nhật state
            await delay;

            setTickets(ticketData);
            setDisplaySkeleton(false);
        }, (error) => {
            console.error("Lỗi lấy dữ liệu vé:", error);
            // Luôn tắt skeleton dù thành công hay lỗi
            setDisplaySkeleton(false);
        });

        return () => unsubscribe();    // Cleanup khi component unmount hoặc khi người dùng đăng xuất
    }, []);

    // Thực hiện hủy vé sau khi người dùng bấm xác nhận trên modal tùy chỉnh
    const confirmCancelTicket = async () => {
        if (!cancellingTicketId) return;

        try {
            setIsSubmitting(true);
            const ticketRef = doc(db, "orders", cancellingTicketId);
            await updateDoc(ticketRef, {
                status: "CANCELLED",
                cancelledAt: new Date()
            });
            setCancellingTicketId(null);
            showAlert("Hủy vé thành công!");
        } catch (error) {
            console.error("Lỗi khi hủy vé:", error);
            setCancellingTicketId(null);
            showAlert("Không thể hủy vé. Vui lòng thử lại sau.");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="my-tickets-page">
            {/* Header */}
            <div className="tickets-header">
                <button onClick={() => navigate("/")} className="btn-back">
                    <img src={backIcon} alt="back" />
                </button>
                <h3>Vé của tôi</h3>
            </div>

            <div className="tickets-container">
                {displaySkeleton ? (
                    <>
                        <TicketSkeleton />
                        <TicketSkeleton />
                        <TicketSkeleton />
                    </>
                ) : !auth.currentUser ? (
                    <div className="empty-state">
                        <p>Vui lòng đăng nhập để xem vé đã đặt</p>
                        <button onClick={() => navigate("/login")}>Đăng nhập ngay</button>
                        
                        {/* Thêm phần tra cứu nhanh bằng mã vé khi chưa đăng nhập */}
                        <p className="lookup-hint-text" style={{ marginTop: "16px", fontSize: "14px", color: "#666" }}>
                            Hoặc bạn đã đặt vé nhưng chưa có tài khoản?{" "}
                            <span 
                                onClick={() => navigate("/lookup-ticket")} 
                                style={{ color: "#1a73e8", cursor: "pointer", fontWeight: "600", textDecoration: "underline" }}
                            >
                                Tra cứu bằng mã vé tại đây
                            </span>
                        </p>
                    </div>
                ) : tickets.length === 0 ? (
                    <div className="empty-state">
                        <p>Bạn chưa có chuyến xe nào</p>
                        <button onClick={() => navigate("/")}>Tìm chuyến xe ngay</button>
                    </div>
                ) : (
                    <div className="tickets-list">
                        {tickets.map((ticket) => (
                            <div
                                key={ticket.id}
                                className={`ticket-item ${ticket.status === "CANCELLED" ? "is-cancelled" : ""}`}
                            >
                                {/* Vé */}
                                <div className="ticket-body-content">
                                    <div className="ticket-top">
                                        <span className="bus-name">{ticket.busName}</span>
                                        <span className={`status ${ticket.status.toLowerCase()}`}>
                                            {ticket.status === "CONFIRMED" ? "Đã xác nhận" :
                                                ticket.status === "CANCELLED" ? "Đã hủy" : ticket.status}
                                        </span>
                                    </div>

                                    <div className="ticket-route">
                                        <div className="point">
                                            <strong>{ticket.departureTime}</strong>
                                            <span>{ticket.from}</span>
                                        </div>
                                        <div className="arrow">→</div>
                                        <div className="point">
                                            <strong>{ticket.dropOffTime || "--:--"}</strong>
                                            <span>{ticket.to}</span>
                                        </div>
                                    </div>

                                    <div className="ticket-info">
                                        <div className="info-item">
                                            <span className="label">Ngày đi</span>
                                            <span className="value">{ticket.departureDate}</span>
                                        </div>
                                        <div className="info-item">
                                            <span className="label">Số ghế</span>
                                            <span className="value">{ticket.seatCount || ticket.seat} ghế</span>
                                        </div>
                                        <div className="info-item">
                                            <span className="label">Tổng tiền</span>
                                            <span className="value price">
                                                {(ticket.totalAmount || ticket.total || 0).toLocaleString()}đ
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                {/* Footer */}
                                <div className="ticket-footer">
                                    <div className="customer-tag">Khách: {ticket.customerName}</div>
                                    <div className="ticket-actions">
                                        {ticket.status === "CONFIRMED" && (
                                            <button
                                                className="btn-cancel"
                                                onClick={() => setCancellingTicketId(ticket.id)}
                                            >
                                                Hủy vé
                                            </button>
                                        )}
                                        <button
                                            className="btn-detail"
                                            onClick={() => navigate(`/ticket-detail/${ticket.id}`)}
                                        >
                                            Chi tiết
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Modal Xác Nhận Hủy Vé tùy chỉnh */}
            {cancellingTicketId && (
                <div className="modal-overlay">
                    <div className="modal-content confirm-modal">
                        <h3>Xác nhận hủy vé</h3>
                        <p>Bạn có chắc chắn muốn hủy vé này không?</p>
                        <div className="modal-actions">
                            <button 
                                type="button" 
                                className="btn-cancel" 
                                onClick={() => setCancellingTicketId(null)}
                                disabled={isSubmitting}
                            >
                                Không
                            </button>
                            <button 
                                type="button" 
                                className="btn-danger" 
                                onClick={confirmCancelTicket}
                                disabled={isSubmitting}
                            >
                                {isSubmitting ? "Đang xử lý..." : "Đồng ý hủy"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Popup Thông báo chung */}
            <CustomAlert
                isOpen={modalInfo.isOpen}
                message={modalInfo.message}
                onClose={() => setModalInfo({ isOpen: false, message: "" })}
            />
        </div>
    );
}