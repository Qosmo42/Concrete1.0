import { useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { BarcodeScanner,BarcodeFormat } from "@capacitor-mlkit/barcode-scanning";
import { db } from "../../../config/firebase";
import { doc, getDoc } from "firebase/firestore";
import { useStatusBar } from "../../../hooks/useStatusBar";
import backIcon from "../../../assets/ic_back.svg";
import type { Ticket } from "../../../types/Trip";
import "./TicketLookupScreen.scss";
import { CustomAlert } from "../../../components/Alert/CustomAlert";

export default function TicketLookupScreen() {
    useStatusBar("light", "#ffffff");
    const navigate = useNavigate();

    const [ticketId, setTicketId] = useState("");
    const [ticket, setTicket] = useState<Ticket | null>(null);
    const [loading, setLoading] = useState(false);
    const [searched, setSearched] = useState(false);
    const [isScanning, setIsScanning] = useState(false);
    const [cameraError, setCameraError] = useState<string | null>(null);

    const [modalInfo, setModalInfo] = useState<{ isOpen: boolean; message: string }>({
        isOpen: false,
        message: "",
    });

    const showAlertModal = useCallback((message: string) => {
        setModalInfo({ isOpen: true, message });
    }, []);

    const fetchTicketById = useCallback(
        async (idToSearch: string) => {
            const trimmedId = idToSearch.trim();
            if (!trimmedId) return;

            setLoading(true);
            setSearched(true);
            setTicket(null);

            try {
                const docRef = doc(db, "orders", trimmedId);
                const docSnap = await getDoc(docRef);

                if (docSnap.exists()) {
                    setTicket({ id: docSnap.id, ...docSnap.data() } as Ticket);
                } else {
                    setTicket(null);
                }
            } catch (error: unknown) {
                console.error("Lỗi khi tra cứu vé:", error);

                const firebaseError = error as { code?: string; message?: string };
                if (firebaseError?.code === "permission-denied") {
                    showAlertModal(
                        "Không có quyền truy cập dữ liệu vé (lỗi phân quyền Firestore). Vui lòng kiểm tra lại quyền truy cập hoặc đăng nhập."
                    );
                } else if (firebaseError?.code === "unavailable") {
                    showAlertModal("Mất kết nối mạng hoặc dịch vụ tạm gián đoạn. Vui lòng thử lại!");
                } else {
                    showAlertModal("Đã xảy ra lỗi khi tra cứu. Vui lòng thử lại.");
                }
            } finally {
                setLoading(false);
            }
        },
        [showAlertModal]
    );

    const handleLookup = (e: React.FormEvent) => {
        e.preventDefault();
        if (!ticketId.trim()) {
            showAlertModal("Vui lòng nhập mã vé!");
            return;
        }
        fetchTicketById(ticketId);
    };

    const ensureCameraPermission = async (): Promise<boolean> => {
        const { camera } = await BarcodeScanner.checkPermissions();
        if (camera === "granted" || camera === "limited") {
            return true;
        }

        const requested = await BarcodeScanner.requestPermissions();
        return requested.camera === "granted" || requested.camera === "limited";
    };

    const handleScanQr = async () => {
        if (isScanning) return;

        setCameraError(null);
        setIsScanning(true);

        try {
            const hasPermission = await ensureCameraPermission();
            if (!hasPermission) {
                const msg =
                    "Quyền truy cập camera đang bị từ chối. Hãy vào Cài đặt ứng dụng -> Quyền -> bật Camera rồi thử lại.";
                setCameraError(msg);
                showAlertModal(msg);
                return;
            }

            const { barcodes } = await BarcodeScanner.scan({
                formats: [BarcodeFormat.QrCode],
            });

            const decodedText = barcodes[0]?.rawValue?.trim();
            if (!decodedText) return;

            const cleanId = decodedText.includes("- Mã vé:")
                ? decodedText.split("- Mã vé:")[1]?.split("\n")[0]?.trim()
                : decodedText;

            const resolvedId = cleanId || decodedText;
            setTicketId(resolvedId);
            await fetchTicketById(resolvedId);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error ?? "");
            // Người dùng bấm nút quay lại/hủy trên màn hình quét native thì không coi là lỗi
            if (/cancel|dismiss/i.test(message)) {
                return;
            }

            console.error("Lỗi khi quét QR:", error);
            const msg = "Không thể mở camera quét QR. Vui lòng thử lại hoặc nhập mã vé thủ công.";
            setCameraError(msg);
            showAlertModal(msg);
        } finally {
            setIsScanning(false);
        }
    };

    const formattedCreatedAt = ticket?.createdAt?.toDate
        ? ticket.createdAt.toDate().toLocaleString("vi-VN")
        : "Không rõ";

    const rawStatus = ticket?.status || "UNKNOWN";
    const statusLabel =
        rawStatus === "CONFIRMED"
            ? "Đã xác nhận"
            : rawStatus === "CANCELLED"
                ? "Đã hủy"
                : rawStatus;

    return (
        <div className="ticket-lookup-page">
            <div className="lookup-header">
                <button
                    onClick={() => navigate(-1)}
                    className="btn-back"
                    type="button"
                >
                    <img src={backIcon} alt="back" />
                </button>
                <h3>Tra cứu thông tin vé</h3>
            </div>

            <div className="lookup-content">
                <div className="qr-scan-toggle">
                    <button
                        type="button"
                        className="btn-toggle-scan"
                        onClick={handleScanQr}
                        disabled={isScanning}
                    >
                        {isScanning ? "Đang mở camera quét QR..." : "Quét mã QR bằng Camera"}
                    </button>
                </div>

                {cameraError && (
                    <div className="camera-permission-hint">{cameraError}</div>
                )}

                <form onSubmit={handleLookup} className="lookup-form">
                    <div className="input-group">
                        <input
                            type="text"
                            placeholder="Nhập mã vé hoặc quét QR..."
                            value={ticketId}
                            onChange={(e) => setTicketId(e.target.value)}
                        />
                        <button type="submit" disabled={loading}>
                            {loading ? "Đang tìm..." : "Tra cứu"}
                        </button>
                    </div>
                </form>

                {searched && !loading && (
                    <div className="lookup-result">
                        {ticket ? (
                            <div className="ticket-card-result">
                                <div className="status-section">
                                    <span className={`status ${rawStatus.toLowerCase()}`}>
                                        {statusLabel}
                                    </span>
                                    <span className="ticket-code">
                                        Mã vé: <strong>{ticket.id}</strong>
                                    </span>
                                </div>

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
                                        <span className="label">Khách hàng:</span>
                                        <span className="value">{ticket.customerName}</span>
                                    </div>
                                    <div className="row">
                                        <span className="label">Số ghế:</span>
                                        <span className="value">{ticket.seatCount || ticket.seat} ghế</span>
                                    </div>
                                    <div className="row">
                                        <span className="label">Tổng tiền:</span>
                                        <span className="value price">
                                            {(ticket.totalAmount || ticket.total || 0).toLocaleString()}đ
                                        </span>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="not-found-result">
                                <p>Không tìm thấy vé với mã này. Vui lòng kiểm tra lại!</p>
                            </div>
                        )}
                    </div>
                )}
            </div>

            <CustomAlert
                isOpen={modalInfo.isOpen}
                message={modalInfo.message}
                onClose={() => setModalInfo({ isOpen: false, message: "" })}
            />
        </div>
    );
}