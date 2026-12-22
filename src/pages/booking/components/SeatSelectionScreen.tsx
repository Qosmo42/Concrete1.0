import React from "react";
import backIcon from "../../../assets/ic_back.svg";
import steeringIcon from "../../../assets/steering-wheel.svg";
import seatSvg from "../../../assets/seat.svg";
import type { Trip } from "../../../types/Trip";

interface SeatSelectionProps {
  trip: Trip;
  vehicleConfig: { type: string; total: number; cols: number; hasDeck: boolean };
  seatCount: number;
  selectedSeats: string[];
  bookedSeats: string[];
  heldByOthersSeats: string[];
  holdRemainingMs: number;
  isLoadingSeats: boolean;
  activeDeck: "A" | "B";
  displayedSeats: string[];
  currentAvailableSeats: number;
  onSeatCountChange: (newCount: number) => void;
  onSelectSeat: (seatId: string) => void;
  setActiveDeck: (deck: "A" | "B") => void;
  onNext: () => void;
  onBack: () => void;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec < 10 ? "0" : ""}${sec}`;
}

export const SeatSelectionScreen: React.FC<SeatSelectionProps> = ({
  trip,
  vehicleConfig,
  seatCount,
  selectedSeats,
  bookedSeats,
  heldByOthersSeats,
  holdRemainingMs,
  isLoadingSeats,
  activeDeck,
  displayedSeats,
  currentAvailableSeats,
  onSeatCountChange,
  onSelectSeat,
  setActiveDeck,
  onNext,
  onBack,
}) => {
  return (
    <div className="booking-page">
      <header className="booking-header">
        <button onClick={onBack} className="btn-back">
          <img src={backIcon} alt="back" />
        </button>
        <h3 className="header-title">Thông tin đặt vé</h3>
      </header>

      <main className="booking-content">
        <section className="card trip-summary">
          <div className="bus-info">
            <span className="tag">Chuyến xe</span>
            <h4 className="bus-name">{trip.transport_information?.name}</h4>
            <p className="vehicle-type">{trip.vehicle_name}</p>
          </div>

          <div className="time-row">
            <div className="point">
              <strong className="time">{trip.departure_time}</strong>
              <span className="location">{trip.merchant_start_point_name}</span>
            </div>
            <div className="duration">
              <span>
                {Math.floor(trip.duration_in_min / 60)}h {trip.duration_in_min % 60}m
              </span>
              <div className="line"></div>
            </div>
            <div className="point align-right">
              <strong className="time">{trip.drop_off_time}</strong>
              <span className="location">{trip.merchant_end_point_name}</span>
            </div>
          </div>
        </section>

        <section className="card seat-selection">
          <div className="seat-header">
            <span className="seat-label">Số lượng ghế</span>
            <span className="seat-available">
              {isLoadingSeats ? "Đang tải..." : `Còn ${currentAvailableSeats} ghế trống`}
            </span>
          </div>

          <div className="seat-counter">
            <button
              type="button"
              className="btn-step"
              onClick={() => onSeatCountChange(seatCount - 1)}
              disabled={seatCount <= 1 || isLoadingSeats}
            >
              −
            </button>
            <span className="seat-value">{seatCount}</span>
            <button
              type="button"
              className="btn-step"
              onClick={() => onSeatCountChange(seatCount + 1)}
              disabled={seatCount >= currentAvailableSeats || isLoadingSeats}
            >
              +
            </button>
          </div>
        </section>

        <section className="card seat-map-section">
          <div className="map-header">
            <div>
              <strong>Sơ đồ ghế ngồi</strong>
              <p className="selected-hint">
                Đã chọn:{" "}
                <b>{selectedSeats.length > 0 ? selectedSeats.join(", ") : "Chưa chọn"}</b> /{" "}
                {seatCount}
                {holdRemainingMs > 0 && (
                  <span className="hold-timer"> · Giữ ghế: {formatCountdown(holdRemainingMs)}</span>
                )}
              </p>
            </div>
            {vehicleConfig.hasDeck && (
              <div className="deck-switcher">
                <button
                  type="button"
                  className={`deck-btn ${activeDeck === "A" ? "active" : ""}`}
                  onClick={() => setActiveDeck("A")}
                >
                  Tầng 1
                </button>
                <button
                  type="button"
                  className={`deck-btn ${activeDeck === "B" ? "active" : ""}`}
                  onClick={() => setActiveDeck("B")}
                >
                  Tầng 2
                </button>
              </div>
            )}
          </div>

          <div className="seat-legend">
            <span className="legend-item">
              <i className="box available"></i> Trống
            </span>
            <span className="legend-item">
              <i className="box selected"></i> Đang chọn
            </span>
            <span className="legend-item">
              <i className="box held"></i> Đang giữ
            </span>
            <span className="legend-item">
              <i className="box booked"></i> Đã đặt
            </span>
          </div>

          {isLoadingSeats ? (
            <div className="seat-loading">Đang tải sơ đồ ghế...</div>
          ) : (
            <div className="bus-body-container">
              <div className="steering-wheel-row">
                <img src={steeringIcon} alt="Vô lăng" className="steering-img" />
                <span className="driver-label">Khu vực tài xế</span>
              </div>

              <div className={`bus-grid cols-${vehicleConfig.cols}`}>
                {displayedSeats.map((seatId) => {
                  const isBooked = bookedSeats.includes(seatId);
                  const isHeldByOther = heldByOthersSeats.includes(seatId);
                  const isSelected = selectedSeats.includes(seatId);
                  const isDisabled = isBooked || isHeldByOther;

                  return (
                    <button
                      key={seatId}
                      type="button"
                      className={`bus-seat ${isBooked ? "booked" : ""} ${
                        isHeldByOther ? "held" : ""
                      } ${isSelected ? "selected" : ""}`}
                      onClick={() => onSelectSeat(seatId)}
                      disabled={isDisabled}
                      title={
                        isBooked ? "Đã đặt" : isHeldByOther ? "Đang được giữ" : `Ghế ${seatId}`
                      }
                    >
                      <div className="seat-icon-wrapper">
                        <img src={seatSvg} alt="Ghế" className="seat-img-icon" />
                        <span className="seat-text">{seatId}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </main>

      <footer className="booking-footer">
        <div className="price-info">
          <span className="label">Tổng cộng</span>
          <strong className="total-price">
            {(seatCount * trip.fare_amount).toLocaleString()}đ
          </strong>
        </div>
        <button className="btn-confirm" onClick={onNext} disabled={isLoadingSeats}>
          Tiếp tục
        </button>
      </footer>
    </div>
  );
};