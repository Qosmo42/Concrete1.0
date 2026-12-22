import { useEffect, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { db } from "../../../config/firebase";
import { doc, getDoc, updateDoc, Timestamp, arrayRemove } from "firebase/firestore";
import { Scanner, type IDetectedBarcode } from "@yudiel/react-qr-scanner";
import { useStatusBar } from "../../../hooks/useStatusBar";
import { CustomAlert } from "../../../components/Alert/CustomAlert";
import { QRCodeSVG } from "qrcode.react";
import backIcon from "../../../assets/ic_back.svg";
import type { Ticket } from "../../../types/Trip";
import "./TicketDetailScreen.scss";

interface TicketWithSeats extends Ticket {
    tripId?: string;
    selectedSeats?: string[];
}

export default function TicketDetailScreen() {
    // Cấu hình thanh trạng thái phía trên (chữ tối trên nền trắng)
    useStatusBar("light", "#ffffff");

    // Lấy tham số `id` của đơn/vé từ URL và hook điều hướng trang
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();

    // State dữ liệu vé, trạng thái tải trang và sao chép mã vé
    const [ticket, setTicket] = useState<TicketWithSeats | null>(null);
    const [loading, setLoading] = useState(true);
    const [copied, setCopied] = useState(false);

    // State điều khiển quét QR bằng camera sau (mở lên là quét ngay)
    const [isScanningQr, setIsScanningQr] = useState(false);
    const [scannedResult, setScannedResult] = useState<string>("");

    // State modal xác nhận hủy vé và thông báo tùy chỉnh
    const [showCancelModal, setShowCancelModal] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const [alertState, setAlertState] = useState<{ isOpen: boolean; message: string }>({
        isOpen: false,
        message: "",
    });

    // Ref quản lý timer copy và chống trùng lặp khi quét
    const copyTimerRef = useRef<number | null>(null);
    const hasScannedRef = useRef(false);

    const showAlert = (message: string) => {
        setAlertState({ isOpen: true, message });
    };

    // Tải chi tiết vé từ Firestore theo `id` trên URL
    useEffect(() => {
        if (!id) {
            setLoading(false);
            return;
        }

        let active = true;

        const fetchTicketDetail = async () => {
            try {
                setLoading(true);
                const docRef = doc(db, "orders", id);
                const docSnap = await getDoc(docRef);

                if (!active) return;

                if (docSnap.exists()) {
                    setTicket({ id: docSnap.id, ...docSnap.data() } as TicketWithSeats);
                } else {
                    setTicket(null);
                }
            } catch (error) {
                console.error("Lỗi khi lấy chi tiết vé:", error);
                if (active) {
                    showAlert("Không thể tải chi tiết vé. Vui lòng thử lại sau.");
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        };

        fetchTicketDetail();

        return () => {
            active = false;
        };
    }, [id]);

    // Dọn dẹp timer khi rời khỏi màn hình
    useEffect(() => {
        return () => {
            if (copyTimerRef.current !== null) {
                window.clearTimeout(copyTimerRef.current);
            }
        };
    }, []);

    // Sao chép mã vé vào clipboard (có fallback cho WebView)
    const handleCopyTicketId = async () => {
        if (!ticket) return;

        try {
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(ticket.id);
            } else {
                const textarea = document.createElement("textarea");
                textarea.value = ticket.id;
                textarea.setAttribute("readonly", "");
                textarea.style.position = "fixed";
                textarea.style.opacity = "0";
                document.body.appendChild(textarea);
                textarea.select();
                document.execCommand("copy");
                document.body.removeChild(textarea);
            }

            setCopied(true);
            if (copyTimerRef.current !== null) {
                window.clearTimeout(copyTimerRef.current);
            }
            copyTimerRef.current = window.setTimeout(() => {
                setCopied(false);
            }, 2000);
        } catch (err) {
            console.error("Không thể sao chép:", err);
            showAlert("Không thể sao chép mã vé tự động.");
        }
    };

    // Bật/tắt chế độ quét QR camera sau
    const handleToggleQrScan = () => {
        hasScannedRef.current = false;
        setIsScanningQr((prev) => !prev);
    };

    // Xử lý khi quét thành công mã QR
    const handleScanSuccess = (detectedCodes: IDetectedBarcode[]) => {
        if (hasScannedRef.current) return;
        const decodedText = detectedCodes[0]?.rawValue?.trim();
        if (!decodedText) return;

        hasScannedRef.current = true;
        setScannedResult(decodedText);
        setIsScanningQr(false);
    };

    // Xử lý khi gặp lỗi quyền camera hoặc khởi tạo camera
    const handleScanError = (error: unknown) => {
        const errName = error instanceof DOMException ? error.name : "";
        const errMessage = error instanceof Error ? error.message : String(error ?? "");

        if (errName === "NotAllowedError" || /permission/i.test(errMessage)) {
            setIsScanningQr(false);
            showAlert(
                "Không thể mở camera sau. Vui lòng kiểm tra quyền Camera của ứng dụng trong Cài đặt."
            );
        }
    };

    // Mở modal xác nhận hủy vé
    const handleOpenCancelModal = () => {
        if (!ticket || ticket.status !== "CONFIRMED") return;
        setShowCancelModal(true);
    };

    // Xác nhận hủy vé và cập nhật trạng thái lên Firestore
    const handleConfirmCancelTicket = async () => {
        if (!ticket) return;

        try {
            setCancelling(true);
            const ticketRef = doc(db, "orders", ticket.id);
            await updateDoc(ticketRef, {
                status: "CANCELLED",
                cancelledAt: Timestamp.now(),
            });

            // Nếu đơn có tripId và danh sách ghế thì trả lại ghế trống trên `trip_seats`
            if (ticket.tripId && Array.isArray(ticket.selectedSeats) && ticket.selectedSeats.length > 0) {
                const seatDocRef = doc(db, "trip_seats", ticket.tripId);
                await updateDoc(seatDocRef, {
                    bookedSeats: arrayRemove(...ticket.selectedSeats),
                    updatedAt: Timestamp.now(),
                });
            }

            setTicket((prev) => (prev ? { ...prev, status: "CANCELLED" } : null));
            setShowCancelModal(false);
            showAlert("Hủy vé thành công!");
        } catch (error) {
            console.error("Lỗi khi hủy vé:", error);
            setShowCancelModal(false);
            showAlert("Không thể hủy vé. Vui lòng thử lại sau.");
        } finally {
            setCancelling(false);
        }
    };

    if (loading) {
        return <div className="loading">Đang tải thông tin chi tiết...</div>;
    }

    if (!ticket) {
        return (
            <div className="not-found">
                <p>Không tìm thấy thông tin vé.</p>
                <button onClick={() => navigate(-1)}>Quay lại</button>
            </div>
        );
    }

    const formattedCreatedAt = ticket.createdAt?.toDate
        ? ticket.createdAt.toDate().toLocaleString("vi-VN")
        : "Không rõ";

    const seatDisplay =
        Array.isArray(ticket.selectedSeats) && ticket.selectedSeats.length > 0
            ? ticket.selectedSeats.join(", ")
            : `${ticket.seatCount || ticket.seat || 1} ghế`;

    // Chuỗi nội dung mã hóa vào QR vé xe
    const qrData = [
        "[THÔNG TIN VÉ XE]",
        `- Mã vé: ${ticket.id}`,
        `- Nhà xe: ${ticket.busName}`,
        `- Khách hàng: ${ticket.customerName}`,
        `- Tuyến đường: ${ticket.from} -> ${ticket.to}`,
        `- Ngày đi: ${ticket.departureDate} - Giờ: ${ticket.departureTime}`,
        `- Ghế: ${seatDisplay}`,
        `- Trạng thái: ${ticket.status === "CONFIRMED" ? "ĐÃ XÁC NHẬN" : "ĐÃ HỦY"}`,
    ].join("\n");

    return (
        <div className="ticket-detail-page">
            {/* Thanh header điều hướng quay lại */}
            <div className="ticket-detail-header">
                <button
                    type="button"
                    onClick={() => {
                        setIsScanningQr(false);
                        navigate(-1);
                    }}
                    className="btn-back"
                >
                    <img src={backIcon} alt="back" />
                </button>
                <h3>Chi tiết vé</h3>
            </div>

            <div className="ticket-detail-content">
                {/* Trạng thái vé và mã vé bấm để sao chép */}
                <div className="status-section">
                    <span className={`status ${ticket.status.toLowerCase()}`}>
                        {ticket.status === "CONFIRMED"
                            ? "Đã xác nhận"
                            : ticket.status === "CANCELLED"
                                ? "Đã hủy"
                                : ticket.status}
                    </span>

                    <div
                        className="ticket-code-wrapper"
                        onClick={handleCopyTicketId}
                        title="Bấm để sao chép mã vé"
                    >
                        <span className="ticket-code">
                            Mã vé: <strong>{ticket.id}</strong>
                        </span>
                        <span className={`copy-badge ${copied ? "copied" : ""}`}>
                            {copied ? "Đã copy! ✓" : "📋 Sao chép"}
                        </span>
                    </div>
                </div>

                {/* Khối mã QR */}
                <div className="qr-section">
                    <div className="qr-container">
                        <QRCodeSVG value={qrData} size={150} level="H" />
                    </div>
                    <p className="qr-instruction">
                        Đưa mã này cho tài xế hoặc nhân viên soát vé khi lên xe
                    </p>

                    <button
                        type="button"
                        className="btn-scan-qr"
                        onClick={handleToggleQrScan}
                    >
                        {isScanningQr ? "✕ Đóng camera quét QR" : "📷 Quét mã QR bằng camera sau"}
                    </button>

                    {isScanningQr && (
                        <div className="rear-qr-scanner-box">
                            <Scanner
                                formats={["qr_code"]}
                                constraints={{ facingMode: "environment" }}
                                components={{
                                    torch: true,
                                    finder: true,
                                }}
                                onScan={handleScanSuccess}
                                onError={handleScanError}
                            />
                        </div>
                    )}

                    {scannedResult && (
                        <div className="scanned-result-box">
                            <strong>Kết quả quét QR:</strong>
                            <pre>{scannedResult}</pre>
                        </div>
                    )}
                </div>

                {/* Thông tin nhà xe, giờ chạy và điểm đón/trả */}
                <div className="card-section">
                    <h4>{ticket.busName}</h4>
                    <div className="route-details">
                        <div className="station">
                            <span className="time">{ticket.departureTime}</span>
                            <span className="place">{ticket.from}</span>
                        </div>
                        <div className="arrow">→</div>
                        <div className="station">
                            <span className="time">{ticket.dropOffTime || "--:--"}</span>
                            <span className="place">{ticket.to}</span>
                        </div>
                    </div>
                </div>

                {/* Thông tin chi tiết vé */}
                <div className="info-section">
                    <div className="row">
                        <span className="label">Thời gian đặt vé:</span>
                        <span className="value">{formattedCreatedAt}</span>
                    </div>
                    <div className="row">
                        <span className="label">Ngày đi:</span>
                        <span className="value">{ticket.departureDate}</span>
                    </div>
                    <div className="row">
                        <span className="label">Họ tên khách hàng:</span>
                        <span className="value">{ticket.customerName}</span>
                    </div>
                    <div className="row">
                        <span className="label">Số ghế:</span>
                        <span className="value">{seatDisplay}</span>
                    </div>
                    <div className="row">
                        <span className="label">Tổng tiền:</span>
                        <span className="value price">
                            {(ticket.totalAmount || ticket.total || 0).toLocaleString()}đ
                        </span>
                    </div>
                </div>

                {/* Nút hủy vé khi vé còn hiệu lực */}
                {ticket.status === "CONFIRMED" && (
                    <div className="action-section">
                        <button
                            type="button"
                            className="btn-cancel-large"
                            onClick={handleOpenCancelModal}
                        >
                            Hủy vé này
                        </button>
                    </div>
                )}
            </div>

            {/* Modal xác nhận hủy vé */}
            {showCancelModal && (
                <div className="modal-overlay">
                    <div className="modal-content confirm-modal">
                        <h3>Xác nhận hủy vé</h3>
                        <p>Bạn có chắc chắn muốn hủy vé này không?</p>
                        <div className="modal-actions">
                            <button
                                type="button"
                                className="btn-cancel"
                                onClick={() => setShowCancelModal(false)}
                                disabled={cancelling}
                            >
                                Không
                            </button>
                            <button
                                type="button"
                                className="btn-danger"
                                onClick={handleConfirmCancelTicket}
                                disabled={cancelling}
                            >
                                {cancelling ? "Đang hủy..." : "Xác nhận hủy"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal thông báo kết quả */}
            <CustomAlert
                isOpen={alertState.isOpen}
                message={alertState.message}
                onClose={() => setAlertState({ isOpen: false, message: "" })}
            />
        </div>
    );
}