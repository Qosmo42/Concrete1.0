import type { Trip } from "../../../types/Trip";
import { useNavigate } from "react-router-dom";
import { useFavorite } from "../../../hooks/useFavorite";
import { formatDuration } from "../../../utils/timeHelper";
import { useStatusBar } from "../../../hooks/useStatusBar";
import "./TripItemCard.scss";

// Assets
import icArrow from "../../../assets/ic_arrow.svg";
import heartIcon from "../../../assets/ic_heart.svg";
import heartSelectIcon from "../../../assets/ic_heart_selected.svg";

export default function TripItemCard({ trip }: { trip: Trip }) {
  useStatusBar('light', '#ffffff');
  const navigate = useNavigate();
  const { isFavorite, toggleFavorite } = useFavorite(trip.uuid);

  return (
    <div className="trip-item" onClick={() => navigate(`/booking/${trip.uuid}`)}>
      <div className="trip-header">
        <span className="departure-time">{trip.departure_time} {trip.departure_date}</span>
        {/* Dùng helper dùng chung */}
        <span className="duration">{formatDuration(trip.duration_in_min)}</span>
      </div>

      {/* Route Box */}
      <div className="trip-route-container">
        <div className="trip-route">
          <span className="station-name">{trip.merchant_start_point_name}</span>
          <div className="route-line">
            <span className="dot"></span>
            <span className="line"></span>
            <img src={icArrow} alt="arrow" />
            <span className="line"></span>
            <span className="dot"></span>
          </div>
          <span className="station-name">{trip.merchant_end_point_name}</span>
        </div>
      </div>

      {/* Provider Info */}
      <div className="trip-provider">
        <div className="provider-left">
          <img className="provider-logo" src={trip.transport_information.image_url} alt="" />
          <div className="provider-text">
            <strong>{trip.transport_information.name}</strong>
            <p className="policy-link">Chi tiết quy định</p>
          </div>
        </div>

        <div className="provider-right">
          <div className="rating-row">
            <span className="star">⭐ {trip.transport_information.rating}</span>
            <img
              src={isFavorite ? heartSelectIcon : heartIcon}
              className="favorite-icon"
              onClick={toggleFavorite}
              alt="favorite"
            />
          </div>
          <p className="vehicle-type">{trip.vehicle_name}</p>
        </div>
      </div>

      {/* Footer */}
      <div className="trip-footer">
        <div className="price-info-group">
          <div className="price-row">
            <span className="price-label">Từ </span>
            <span className="price-value">{trip.fare_amount.toLocaleString()} đ</span>
          </div>
          <p className="seats-left">Chỉ còn {trip.available_seat} chỗ trống</p>
        </div>

        <button className="btn-next" onClick={() => navigate(`/booking/${trip.uuid}`)}>
          Tiếp tục
        </button>
      </div>
    </div>
  );
}