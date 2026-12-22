import React, { useState } from 'react';
import backIcon from "../../../assets/ic_back.svg";
import type { Trip } from "../../../types/Trip";

interface PassengerInfoProps {
  trip: Trip;
  seatCount: number;
  selectedSeats: string[];
  name: string;
  phone: string;
  setName: (val: string) => void;
  setPhone: (val: string) => void;
  isSubmitting: boolean;
  onBack: () => void;
  onSubmit: () => void;
}

export const PassengerInfoScreen: React.FC<PassengerInfoProps> = ({
  trip,
  seatCount,
  selectedSeats,
  name,
  phone,
  setName,
  setPhone,
  isSubmitting,
  onBack,
  onSubmit,
}) => {
  const [discountCode, setDiscountCode] = useState("");
  const [discountPercent, setDiscountPercent] = useState(0);

  const subTotal = seatCount * trip.fare_amount;
  const discountAmount = (subTotal * discountPercent) / 100;
  const finalAmount = subTotal - discountAmount;

  const handleApplyDiscount = () => {
    if (!discountCode.trim()) {
      alert("Vui lòng nhập mã giảm giá!");
      return;
    }
    // Giả lập mã giảm giá (ví dụ: GIAM10 giảm 10%)
    if (discountCode.toUpperCase() === "GIAM10") {
      setDiscountPercent(10);
      alert("Áp dụng mã giảm giá 10% thành công!");
    } else {
      alert("Mã giảm giá không hợp lệ hoặc đã hết hạn!");
      setDiscountPercent(0);
    }
  };

  return (
    <div className="booking-page">
      <header className="booking-header">
        <button onClick={onBack} className="btn-back">
          <img src={backIcon} alt="back" />
        </button>
        <h3 className="header-title">Thông tin người đi & Ưu đãi</h3>
      </header>

      <main className="booking-content">
        {/* Tóm tắt ghế đã chọn */}
        <section className="card summary-card" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: '13px', color: '#64748b' }}>Ghế đã chọn:</div>
          <div style={{ fontSize: '16px', fontWeight: 700, color: '#0060c4', marginTop: '4px' }}>
            {selectedSeats.join(", ")} ({seatCount} ghế)
          </div>
        </section>

        {/* Thông tin khách hàng */}
        <section className="card customer-info">
          <strong>Thông tin người đi</strong>
          <div className="input-group">
            <input
              type="text"
              className="input-field"
              placeholder="Họ và tên người đi"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <input
              type="tel"
              className="input-field"
              placeholder="Số điện thoại liên hệ"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <p className="note">* Vé điện tử sẽ được gửi về số điện thoại này</p>
        </section>

        {/* Mã giảm giá / Voucher */}
        <section className="card discount-card" style={{ padding: '16px' }}>
          <strong style={{ display: 'block', marginBottom: '8px', fontSize: '14px' }}>Mã giảm giá</strong>
          <div style={{ display: 'flex', gap: '8px' }}>
            <input
              type="text"
              className="input-field"
              style={{ marginTop: 0, flex: 1 }}
              placeholder="Nhập mã ưu đãi (VD: GIAM10)"
              value={discountCode}
              onChange={(e) => setDiscountCode(e.target.value)}
            />
            <button
              type="button"
              style={{
                background: '#f1f5f9',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                padding: '0 16px',
                fontWeight: 600,
                color: '#0060c4',
                cursor: 'pointer',
                fontSize: '13px'
              }}
              onClick={handleApplyDiscount}
            >
              Áp dụng
            </button>
          </div>
          {discountPercent > 0 && (
            <div style={{ fontSize: '12px', color: '#10b981', marginTop: '6px', fontWeight: 500 }}>
              Đã giảm {discountPercent}% cho tổng giá vé.
            </div>
          )}
        </section>
      </main>

      {/* Footer Bước 2: Nút Thanh toán ngay */}
      <footer className="booking-footer">
        <div className="price-info">
          <span className="label">Tổng cộng</span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
            <strong className="total-price">
              {finalAmount.toLocaleString()}đ
            </strong>
            {discountPercent > 0 && (
              <span style={{ fontSize: '12px', textDecoration: 'line-through', color: '#94a3b8' }}>
                {subTotal.toLocaleString()}đ
              </span>
            )}
          </div>
        </div>
        <button
          className={`btn-confirm ${isSubmitting ? 'loading' : ''}`}
          onClick={onSubmit}
          disabled={isSubmitting}
        >
          {isSubmitting ? "Đang xử lý..." : "Thanh toán ngay"}
        </button>
      </footer>
    </div>
  );
};