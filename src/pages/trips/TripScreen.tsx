import { useMemo, useState, useRef, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import moment from "moment";

// Data Types
import data from "../../data/locchuyenxe.json";
import type { Trip } from "../../types/Trip";
import { type FilterState } from "../../types/FilterEnums";

// Hooks
import { useStatusBar } from "../../hooks/useStatusBar";
import { TIME_RANGE_MAP, timeToMinutes, formatToISODate } from "../../utils/timeHelper";

// Components
import TripHeader from "./component/TripHeader";
import DateSelector from "./component/DateSelector";
import FilterSortBar from "./component/FilterSortBar";
import TripListContent from "./component/TripListContent";
import FilterModal from "./component/FilterView";

import "./TripScreen.scss";

const ITEMS_PER_PAGE = 10;

export default function TripScreen() {
  useStatusBar('light', '#ffffff');
  const navigate = useNavigate();

  // States
  const allTrips: Trip[] = useMemo(() => data.json.coreData.data, []);
  const [openFilter, setOpenFilter] = useState(false);
  const [filterState, setFilterState] = useState<FilterState | null>(null);
  const [sort, setSort] = useState<string>("");
  const [visibleCount, setVisibleCount] = useState(ITEMS_PER_PAGE);
  const [isLoading, setIsLoading] = useState(false);

  // Refs
  const loaderRef = useRef<HTMLDivElement | null>(null);
  const dateRefs = useRef(new Map<string, HTMLDivElement | null>());

  // Logic xử lý dữ liệu
  // Lấy danh sách ngày có chuyến, format về ISO để dễ so sánh. Sắp xếp ngày tăng dần.
  const dates = useMemo(() => {
    const dateSet = new Set<string>();  // Dùng Set để tránh trùng lặp ngày
    allTrips.forEach((t) => {
      const formatted = formatToISODate(t.departure_date);  // Format về ISO (YYYY-MM-DD) để dễ so sánh và hiển thị
      if (formatted) dateSet.add(formatted);
    });
    return Array.from(dateSet).sort();
  }, [allTrips]);

  // Khởi tạo ngày được chọn mặc định là hôm nay nếu không chọn ngày đầu tiên trong danh sách.
  const [selectedDate, setSelectedDate] = useState(() => {
    const today = moment().format("YYYY-MM-DD");
    return dates.includes(today) ? today : (dates[0] || "");  // Nếu có chuyến thì chọn hôm nay/ngày đầu tiên/không để trống
  });

  // Kiểm tra xem có bộ lọc nào đang được áp dụng hay không
  const hasFilter = useMemo(() => !!( // Toán tử !! để chuyển về boolean
    filterState?.timeRanges.length ||
    filterState?.operators.length ||
    filterState?.vehicleTypes.length ||
    (filterState && (filterState.minPrice !== 50000 || filterState.maxPrice !== 700000))
  ), [filterState]);  // Đảm bảo chỉ tính toán lại khi filterState thay đổi

  // Lọc và sắp xếp danh sách chuyến xe
  const filteredTrips = useMemo(() => {
    if (!selectedDate) return [];
    let list = allTrips.filter(t => formatToISODate(t.departure_date) === selectedDate);

    // Xử lý lọc
    if (filterState) {
      const { minPrice, maxPrice, operators, vehicleTypes, timeRanges } = filterState;
      list = list.filter((t) => {
        // Lọc theo giá
        if (t.fare_amount < minPrice || t.fare_amount > maxPrice) return false;
        // Lọc theo nhà xe và loại xe
        if (operators.length && !operators.includes(t.transport_information?.name)) return false;
        if (vehicleTypes.length && !vehicleTypes.includes(t.vehicle_name)) return false;
        // Lọc theo khung giờ
        if (timeRanges.length) {
          const tripMins = timeToMinutes(t.departure_time);
          return timeRanges.some((r: string) =>
            tripMins >= TIME_RANGE_MAP[r].start && tripMins <= TIME_RANGE_MAP[r].end
          );
        }
        return true;
      });
    }

    // Xử lý sắp xếp
    if (sort) {
      const [type, order] = sort.split("-");  // Biến sort có dạng chuỗi time asc/desc, price asc/desc, rating asc/desc
      const isAsc = order === "asc";    // Chia thành 2 biến để dễ đọc hơn(tiêu chí/ hướng sắp xếp)
      list.sort((a, b) => {
        let res = 0;
        // Sắp xếp theo tiêu chí nào thì so sánh theo tiêu chí đó, nếu cùng tiêu chí thì giữ nguyên thứ tự (res = 0)
        if (type === "time") res = timeToMinutes(a.departure_time) - timeToMinutes(b.departure_time);
        // Nếu có giá vé thì so sánh, nếu không có thì coi như giá 0 để không bị lỗi
        else if (type === "price") res = a.fare_amount - b.fare_amount;
        else if (type === "rating") res = (a.transport_information?.rating ?? 0) - (b.transport_information?.rating ?? 0);
        return isAsc ? res : -res;
      });
    }
    return list;
  }, [allTrips, selectedDate, filterState, sort]);

  // Danh sách hiển thị dựa trên số lượng đã load (phân trang ảo)
  const visibleTrips = useMemo(() => filteredTrips.slice(0, visibleCount), [filteredTrips, visibleCount]);

  // Handlers
  const handleDateChange = useCallback((date: string) => {
    if (date === selectedDate || isLoading) return; // Nếu chọn lại ngày đang hiển thị hoặc đang ở trạng thái loading thì không làm gì
    setIsLoading(true);
    setSelectedDate(date);
    setVisibleCount(ITEMS_PER_PAGE);

    setTimeout(() => {
      setIsLoading(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 400);  // Delay 400ms để có thời gian hiển thị hiệu ứng loading và tránh việc người dùng click quá nhanh
  }, [selectedDate, isLoading]);

  const toggleSort = useCallback((type: string) => {
    setSort((prev) => {
      let nextSort = "";
      if (!prev.startsWith(type)) nextSort = `${type}-asc`;   // Nếu chưa sắp xếp theo tiêu chí này thì mặc định là tăng dần
      else if (prev.endsWith("asc")) nextSort = `${type}-desc`;
      else nextSort = `${type}-asc`;

      return nextSort;
    });
    setVisibleCount(ITEMS_PER_PAGE);  // Reset số lượng hiển thị về ban đầu
  }, []);

  // Cuộn đến ngày được chọn khi thay đổi ngày
  useEffect(() => {
    if (selectedDate) {
      const element = dateRefs.current.get(selectedDate);
      element?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    }
  }, [selectedDate]);

  // Xử lý phân trang khi cuộn đến cuối danh sách (auto load more)
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      // Chỉ hoạt động khi thỏa mãn 3 điều kiện loadRef đang hiển thị/chưa load hết tất cả chuyến/không đang ở trạng thái loading
      if (entries[0].isIntersecting && visibleCount < filteredTrips.length && !isLoading) {
        setVisibleCount(prev => prev + ITEMS_PER_PAGE);
      }
    }, { threshold: 0.1 });

    const currentLoader = loaderRef.current;
    if (currentLoader) observer.observe(currentLoader);
    return () => { if (currentLoader) observer.unobserve(currentLoader); };
  }, [visibleCount, filteredTrips.length, isLoading]);  // Nếu 3 giá trị này thay đổi thì sẽ thiết lập lại

  return (
    <div className="trip-list-page">
      <div className="top-sticky-container">
        {/* Thanh điều hướng và bộ lọc */}
        <TripHeader
          onBack={() => navigate(-1)}
          showClear={!!sort || hasFilter}
          onClear={() => { setSort(""); setFilterState(null); }}
        />

        <DateSelector
          dates={dates}
          selectedDate={selectedDate}
          onDateChange={handleDateChange}
          dateRefs={dateRefs}
        />

        <FilterSortBar
          sort={sort}
          hasFilter={hasFilter}
          onToggleSort={toggleSort}
          onOpenFilter={() => setOpenFilter(true)}
        />
      </div>
      {/* Danh sách chuyến xe */}
      <TripListContent
        isLoading={isLoading}
        trips={visibleTrips}
        totalCount={filteredTrips.length}
        visibleCount={visibleCount}
        loaderRef={loaderRef}
      />
      {/* Bộ lọc nâng cao */}
      <FilterModal
        open={openFilter}
        onClose={() => setOpenFilter(false)}
        onApply={(f) => { setFilterState(f); setOpenFilter(false); }}
        selectedDate={selectedDate}
        initialFilter={filterState}
      />
    </div>
  );
}