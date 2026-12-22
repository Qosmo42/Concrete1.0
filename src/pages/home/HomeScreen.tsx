import { useState, useMemo } from "react";
import moment from "moment";
import data from "../../data/locchuyenxe.json";
import DestinationCard from "../trips/component/DestinationCard";
import TripItemCard from "../trips/component/TripItemCard"; 
import StickySearchBar from "../../components/SearchBar/StickySearchBar";
import { getDestinations } from "../../services/getDestinations";
import { formatToISODate } from "../../utils/timeHelper";
import type { Trip } from "../../types/Trip";

import "./HomeScreen.scss";

export default function Home() {
  const trips: Trip[] = useMemo(() => data.json.coreData.data as Trip[], []);
  const destinations = getDestinations(trips);
  const [selectedDestination, setSelectedDestination] = useState<string | null>(null);

  // Logic lấy ngày
  const dates = useMemo(() => {
    const dateSet = new Set<string>();
    trips.forEach((t) => {
      const formatted = formatToISODate(t.departure_date);
      if (formatted) dateSet.add(formatted);
    });
    return Array.from(dateSet).sort();
  }, [trips]);

  // Lấy ngày hôm nay hoặc ngày đầu tiên có dữ liệu
  const selectedDate = useMemo(() => {
    const today = moment().format("YYYY-MM-DD");
    return dates.includes(today) ? today : (dates[0] || "");
  }, [dates]);

  // --- HIỂN THỊ 10 CHUYẾN XE NGẪU NHIÊN ---
  const randomTrips = useMemo(() => {
    if (!selectedDate) return [];

    // Lọc xe theo đúng ngày đã xác định ở trên
    const tripsInDay = trips.filter(
      (t) => formatToISODate(t.departure_date) === selectedDate
    );

    // Trộn ngẫu nhiên danh sách xe của ngày đó và lấy 10 xe đầu tiên
    return [...tripsInDay]
      .sort((a, b) => {
        // Tạo một số dựa trên UUID của chuyến xe kết hợp với ngày đã chọn sau đó 
        // lấy độ dài chuỗi chia lấy dư cho 7 để tạo seed ngẫu nhiên nhưng vẫn đảm 
        // bảo cùng một ngày
        const seedA = (a.uuid + selectedDate).length % 7;
        const seedB = (b.uuid + selectedDate).length % 7;
        return seedA - seedB; 
      })
      .slice(0, 10);
  }, [trips, selectedDate]);

  // Lọc từ DestinationCard
  const displayTrips = useMemo(() => {
    if (selectedDestination) {
      // Thêm điều kiện lọc theo cả điểm đến và ngày đã chọn
      return trips.filter((t) => 
        t.merchant_end_point_name === selectedDestination && 
        formatToISODate(t.departure_date) === selectedDate
      );
    }
    return randomTrips;
  }, [selectedDestination, trips, selectedDate, randomTrips]);

  return (
    <div className="home-page">
      <header className="home-header-safe">
        <StickySearchBar />
      </header>

      <div className="home-container">
        <div className="home-body">
          {/* Phần điểm đến */}
          <section className="home-section-spacing">
            <div className="section-header">
              <h3 className="section-title">Khám phá điểm đến</h3>
              {selectedDestination && (
                <button className="btn-clear-filter" onClick={() => setSelectedDestination(null)}>
                  Tất cả
                </button>
              )}
            </div>

            <div className="destination-scroll hide-scrollbar">
              {destinations.map((d) => (
                <DestinationCard
                  key={d.name}
                  destination={d}
                  active={selectedDestination === d.name}
                  onClick={() => {
                    setSelectedDestination(d.name);
                    document.getElementById("trip-list-section")?.scrollIntoView({ behavior: "smooth" });
                  }}
                />
              ))}
            </div>
          </section>

          {/* Danh sách chuyến xe */}
          <section id="trip-list-section">
            <div className="section-header">
              <div>
                <h3 className="section-title">
                  {selectedDestination 
                    ? `Xe đi ${selectedDestination}` 
                    : `Gợi ý cho bạn`}
                </h3>
                <p className="section-subtitle">
                  {displayTrips.length} chuyến xe chất lượng
                </p>
              </div>
            </div>

            <div className="trip-items"> 
              {displayTrips.length > 0 ? (
                displayTrips.map((trip) => (
                  <TripItemCard key={trip.uuid} trip={trip} />
                ))
              ) : (
                <div className="empty-state">
                  <p className="empty-state-text">Hiện chưa có chuyến xe cho ngày này</p>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}