import { useState } from "react";
import { useNavigate } from "react-router-dom";
import data from "../../../data/promotion.json";
import "./VoucherScreen.scss";

interface LocationItem {
    id: number;
    name: string;
}

interface Promotion {
    voucherCode: string;
    promotionTitle: string;
    description: string;
    information?: string;
    promotionExpiry: string;
    applyFrom: string;
    minTranxAmount: string;
    locations?: LocationItem[];
}

export default function VoucherScreen() {
    const navigate = useNavigate();
    const [copiedCode, setCopiedCode] = useState<string | null>(null);

    const promotions: Promotion[] = data?.data?.json?.data?.promotions || [];

    const handleCopyCode = (code: string) => {
        navigator.clipboard.writeText(code);
        setCopiedCode(code);
        setTimeout(() => {
            setCopiedCode(null);
        }, 2000);
    };

    return (
        <div className="voucher-page">
            {/* Header */}
            <div className="voucher-header">
                <button className="back-btn" onClick={() => navigate(-1)}>
                    ‹
                </button>
                <h2>Mã ưu đãi của bạn</h2>
            </div>

            {/* Danh sách mã giảm giá */}
            <div className="voucher-list">
                {promotions.length > 0 ? (
                    promotions.map((item, index) => (
                        <div className="voucher-card" key={index}>
                            <div className="voucher-left">
                                <div className="voucher-icon">🎁</div>
                            </div>
                            <div className="voucher-content">
                                <div className="voucher-code-title">
                                    <span className="code-text">{item.voucherCode}</span>
                                </div>
                                <h4 className="voucher-title">{item.promotionTitle}</h4>
                                <p className="voucher-desc">{item.description}</p>
                                <p className="voucher-info">{item.information}</p>
                                
                                {item.locations && item.locations.length > 0 && (
                                    <p className="voucher-location">
                                        Khu vực: {item.locations.map(loc => loc.name).join(", ")}
                                    </p>
                                )}

                                <div className="voucher-footer">
                                    <span className="expiry-date">HSD: {item.promotionExpiry}</span>
                                    <button 
                                        className="copy-btn"
                                        onClick={() => handleCopyCode(item.voucherCode)}
                                    >
                                        {copiedCode === item.voucherCode ? "Đã chép!" : "Sao chép mã"}
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))
                ) : (
                    <div className="empty-voucher">Không có mã giảm giá nào.</div>
                )}
            </div>
        </div>
    );
}