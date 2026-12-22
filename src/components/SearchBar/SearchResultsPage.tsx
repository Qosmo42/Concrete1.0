import { useMemo } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import moment from "moment";
import locationData from "../../data/locchuyenxe.json";
import TripItemCard from "../../pages/trips/component/TripItemCard";
import type { Trip } from "../../types/Trip";
import "./SearchResultsPage.scss";

// Import icon back
import icBack from "../../assets/ic_back.svg";

interface LocationDataStructure {
  json?: {
    coreData?: {
      data?: Trip[];
    };
  };
}

interface SearchResultsHeaderProps {
  destinationQuery: string;
  onBack: () => void;
}

// Component header tách riêng để dễ style nền trắng và vùng cố định trên cùng
function SearchResultsHeader({ destinationQuery, onBack }: SearchResultsHeaderProps) {
  return (
    <div className="search-results-top-fixed">
      {/* Header */}
      <div className="search-results-header-bar">
        <img
          src={icBack}
          alt="Back"
          className="back-icon-img"
          onClick={onBack}
        />
        <h2 className="header-title">Chọn chuyến đi</h2>
      </div>

      {/* Thông tin phụ đề tìm kiếm theo địa điểm */}
      <div className="results-sub-header">
        <p>Chuyến xe đến: <span>"{destinationQuery}"</span></p>
      </div>
    </div>
  );
}

export default function SearchResultsPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const destinationQuery = searchParams.get("destination") || "";

  const typedData = locationData as LocationDataStructure;
  const dataArray = typedData.json?.coreData?.data || [];

  const fallbackMinTime = useMemo(() => {
    if (dataArray.length === 0) return moment();
    let earliest = moment();
    let hasValid = false;

    dataArray.forEach((item) => {
      if (item.departure_time) {
        let t = moment(item.departure_time, "YYYY-MM-DD HH:mm", true);
        if (!t.isValid()) {
          t = moment(item.departure_time);
        }
        if (t.isValid() && (!hasValid || t.isBefore(earliest))) {
          earliest = t;
          hasValid = true;
        }
      }
    });

    return hasValid ? earliest : moment();
  }, [dataArray]);

  const filteredTrips = useMemo(() => {
    const todayStr = fallbackMinTime.format("YYYY-MM-DD");

    return dataArray.filter((item) => {
      if (item.departure_time) {
        let tripTime = moment(item.departure_time, "YYYY-MM-DD HH:mm", true);
        if (!tripTime.isValid()) {
          tripTime = moment(`${todayStr} ${item.departure_time}`, "YYYY-MM-DD HH:mm");
        }
        if (tripTime.isValid() && tripTime.isBefore(fallbackMinTime)) {
          return false;
        }
      }

      if (destinationQuery) {
        const endPoint = item.merchant_end_point_name || "";
        const matchesDestination = endPoint.toLowerCase().includes(destinationQuery.toLowerCase());
        if (!matchesDestination) return false;
      }

      return true;
    });
  }, [dataArray, destinationQuery, fallbackMinTime]);

  return (
    <div className="search-results-container">
      {/* Phần header cố định trên cùng */}
      <SearchResultsHeader
        destinationQuery={destinationQuery}
        onBack={() => navigate(-1)}
      />

      <div className="results-list">
        {filteredTrips.length > 0 ? (
          filteredTrips.map((trip, index) => (
            <TripItemCard key={trip.uuid || index} trip={trip} />
          ))
        ) : (
          <div className="no-results">
            <p>Không tìm thấy chuyến xe nào phù hợp với địa điểm và khung giờ này.</p>
          </div>
        )}
      </div>
    </div>
  );
}