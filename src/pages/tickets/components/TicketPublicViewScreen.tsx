import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { db } from "../../../config/firebase";
import { doc, getDoc } from "firebase/firestore";
import { useStatusBar } from "../../../hooks/useStatusBar";
import { Html5QrcodeScanner } from "html5-qrcode";
import backIcon from "../../../assets/ic_back.svg";
import type { Ticket } from "../../../types/Trip";
import { CustomAlert } from "../../../components/Alert/CustomAlert";
import "./TicketLookupScreen.scss";

export default function TicketLookupScreen() {
    useStatusBar('light', '#ffffff');
    const navigate = useNavigate();

    const [ticketId, setTicketId] = useState("");
    const [ticket, setTicket] = useState<Ticket | null>(null);
    const [loading, setLoading] = useState(false);
    const [searched, setSearched] = useState(false);
    const [isScanning, setIsScanning] = useState(false);

    // State quản lý Popup
    const [modalInfo, setModalInfo] = useState<{ isOpen: boolean; message: string }>({
        isOpen: false,
        message: "",
    });

    const scannerRef = useRef<Html5QrcodeScanner | null>(null);

    const showAlertModal = (message: string) => {
        setModalInfo({ isOpen: true, message });
    };

    const fetchTicketById = async (idToSearch: string) => {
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
        } catch (error) {
            console.error("Lỗi khi tra cứu vé:", error);
            showAlertModal("Đã xảy ra lỗi khi tra cứu. Vui lòng thử lại.");
        } finally {
            setLoading(false);
        }
    };

    const handleLookup = (e: React.FormEvent) => {
        e.preventDefault();
        if (!ticketId.trim()) {
            showAlertModal("Vui lòng nhập mã vé!");
            return;
        }
        fetchTicketById(ticketId);
    };

    useEffect(() => {
        if (isScanning) {
            const scanner = new Html5QrcodeScanner(
                "reader",
                { fps: 10, qrbox: { width: 250, height: 250 } },
                false
            );
            scannerRef.current = scanner;

            scanner.render(
                (decodedText) => {
                    const cleanId = decodedText.includes("- Mã vé:") 
                        ? decodedText.split("- Mã vé:")[1]?.split("\n")[0]?.trim() 
                        : decodedText.trim();

                    setTicketId(cleanId || decodedText);
                    scanner.clear();
                    setIsScanning(false);
                    fetchTicketById(cleanId || decodedText);
                },
                (error) => {
                    console.debug(error);
                }
            );
        }

        return () => {
            if (scannerRef.current) {
                scannerRef.current.clear().catch((error) => console.error("Failed to clear scanner", error));
            }
        };
    }, [isScanning]);

    const formattedCreatedAt = ticket?.createdAt?.toDate
        ? ticket.createdAt.toDate().toLocaleString("vi-VN")
        : "Không rõ";

    return (
        <div className="ticket-lookup-page" style={{ position: "relative" }}>
            {/* Header */}
            <div className="lookup-header">
                <button onClick={() => navigate(-1)} className="btn-back">
                    <img src={backIcon} alt="back" />
                </button>
                <h3>Tra cứu thông tin vé</h3>
            </div>

            <div className="lookup-content">
                <div className="qr-scan-toggle">
                    <button 
                        type="button" 
                        className="btn-toggle-scan" 
                        onClick={() => setIsScanning(!isScanning)}
                    >
                        {isScanning ? "✕ Đóng camera quét QR" : "Quét mã QR bằng Camera"}
                    </button>
                </div>

                {isScanning && <div id="reader" style={{ width: "100%", marginBottom: "15px" }}></div>}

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
                                    <span className={`status ${ticket.status.toLowerCase()}`}>
                                        {ticket.status === "CONFIRMED" ? "Đã xác nhận" :
                                         ticket.status === "CANCELLED" ? "Đã hủy" : ticket.status}
                                    </span>
                                    <span className="ticket-code">Mã vé: <strong>{ticket.id}</strong></span>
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

            {/* GỌI COMPONENT DÙNG CHUNG */}
            <CustomAlert
                isOpen={modalInfo.isOpen}
                message={modalInfo.message}
                onClose={() => setModalInfo({ isOpen: false, message: "" })}
            />
        </div>
    );
}