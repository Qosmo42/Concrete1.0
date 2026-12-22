import { useMemo, useState, useEffect, useCallback } from "react";
import { TIME_RANGE_MAP, formatToISODate } from "../../../utils/timeHelper";
import tripsData from "../../../data/locchuyenxe.json";
import { FilterKey, type FilterState, type FilterKeyType } from "../../../types/FilterEnums";
import type { Trip } from "../../../types/Trip";
import { PriceRangeSection } from "./PriceRangeSection";
import "react-range-slider-input/dist/style.css";

// Assets
import icSelect from "../../../assets/ic_select.svg";
import icSelected from "../../../assets/ic_selected.svg";
import icClose from "../../../assets/ic_close.svg";
import "./FilterView.scss";


const PRICE_CONFIG = {
  MIN: 0,
  MAX: 3_000_000,
  STEP: 50_000,
  DEFAULT_MIN: 0,
  DEFAULT_MAX: 3_000_000,
};

const TIME_OPTIONS = [
  { id: "early", label: "Sáng sớm", from: "00:00", to: "06:00" },
  { id: "morning", label: "Buổi sáng", from: "06:01", to: "12:00" },
  { id: "noon", label: "Buổi trưa", from: "12:01", to: "18:00" },
  { id: "evening", label: "Buổi tối", from: "18:01", to: "23:59" },
];

interface Props {
  open: boolean;
  onClose: () => void;
  onApply: (filter: FilterState) => void;
  selectedDate: string;
  initialFilter?: FilterState | null;
}

export default function FilterModal({ open, onClose, onApply, selectedDate, initialFilter }: Props) {
  const [isAnimate, setIsAnimate] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const trips = useMemo(() => tripsData.json.coreData.data as Trip[], []);

  const shouldRender = open || isClosing;

  useEffect(() => {
    let timerId: ReturnType<typeof setTimeout>;
    let rafId: number;

    if (open) {
      // Dùng rAF để tách biệt luồng cập nhật state với lần render đầu tiên của modal
      rafId = requestAnimationFrame(() => {
        setIsClosing(false);
        setIsAnimate(true);
      });
    } else {
      // Thay vì gọi trực tiếp, dùng setTimeout(..., 0) hoặc rAF 
      // để đưa việc cập nhật này vào hàng đợi (Queue), tránh xung đột render đồng bộ.
      timerId = setTimeout(() => {
        setIsAnimate(false);
        setIsClosing(true);

        // Sau đó đợi animation (300ms) để dọn dẹp modal hoàn toàn
        const closeTimer = setTimeout(() => {
          setIsClosing(false);
        }, 300);

        return () => clearTimeout(closeTimer);
      }, 0);
    }

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
    };
  }, [open]);

  // State lưu lựa chọn của người dùng
  const [filter, setFilter] = useState<FilterState>(() => {
    return initialFilter || {
      [FilterKey.TIME_RANGES]: [],
      minPrice: PRICE_CONFIG.DEFAULT_MIN,
      maxPrice: PRICE_CONFIG.DEFAULT_MAX,
      [FilterKey.OPERATORS]: [],
      [FilterKey.VEHICLE_TYPES]: [],
    };
  });

  // Lấy danh sách nhà xe và loại xe trong dữ liệu
  const { operators, vehicleTypes } = useMemo(() => {
    const opMap = new Map<string, string>();
    const vSet = new Set<string>();   // Dùng Set để tránh trùng
    trips.forEach((t: Trip) => {
      const name = t.transport_information?.name;
      const img = t.transport_information?.image_url;
      if (name) opMap.set(name, img);   // Nếu có tên nhà xe, lưu vào map
      if (t.vehicle_name) vSet.add(t.vehicle_name);   // Nếu có loại xe, thêm vào set
    });
    return {
      operators: Array.from(opMap.entries()).map(([name, image]) => ({ name, image })),
      vehicleTypes: Array.from(vSet),
    };
  }, [trips]);

  // Tính số lượng chuyến sau khi áp dụng bộ lọc để hiển thị trên nút "Áp dụng"
  const filteredTripsCount = useMemo(() => {
    return trips.filter((t: Trip) => {
      // Lọc theo ngày
      if (formatToISODate(t.departure_date) !== selectedDate) return false;
      const price = t.fare_amount || 0;
      // Lọc theo giá
      if (price < filter.minPrice || price > filter.maxPrice) return false;
      // Lọc theo nhà xe và loại xe
      if (filter[FilterKey.OPERATORS].length > 0 && !filter[FilterKey.OPERATORS].includes(t.transport_information?.name)) return false;
      if (filter[FilterKey.VEHICLE_TYPES].length > 0 && !filter[FilterKey.VEHICLE_TYPES].includes(t.vehicle_name)) return false;
      // Lọc theo khung giờ
      if (filter[FilterKey.TIME_RANGES].length > 0) {
        const [h, m] = t.departure_time.split(":").map(Number);
        const tripTotalMinutes = h * 60 + m;  // Đổi giờ ra phút
        return filter[FilterKey.TIME_RANGES].some(rangeId => {
          const range = TIME_RANGE_MAP[rangeId];
          return tripTotalMinutes >= range.start && tripTotalMinutes <= range.end;
        });
      }
      return true;
    }).length;
  }, [trips, filter, selectedDate]);  // Chỉ tính lại khi danh sách gốc, thay đổi filter hoặc ngày được chọn thay đổi

  const handleToggle = (key: FilterKeyType, value: string) => {
    setFilter(prev => {
      const currentList = prev[key] as string[];
      return {
        ...prev,    // Giữ nguyên các giá trị khác
        [key]: currentList.includes(value) ? currentList.filter(v => v !== value) : [...currentList, value] // Cập nhật đè lên mảng tương ứng
      };
    });
  };

  const handleReset = () => {
    setFilter({
      [FilterKey.TIME_RANGES]: [],
      minPrice: PRICE_CONFIG.DEFAULT_MIN,
      maxPrice: PRICE_CONFIG.DEFAULT_MAX,
      [FilterKey.OPERATORS]: [],
      [FilterKey.VEHICLE_TYPES]: [],
    });
  };

  // Dùng useCallback để tránh PriceRangeSection bị re-render vô ích
  const handlePriceChangeFinished = useCallback((values: number[]) => {
    setFilter(prev => ({ ...prev, minPrice: values[0], maxPrice: values[1] }));
  }, []);

  if (!shouldRender) return null;

  return (
    <div className={`filter-overlay ${isAnimate ? "show" : ""}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`filter-modal ${isAnimate ? "slide-up" : ""}`}>
        <div className="filter-header">
          <img src={icClose} alt="close" onClick={onClose} style={{ cursor: 'pointer' }} />
          <h3 className="filter-title">Lọc chuyến xe</h3>
        </div>

        <div className="filter-content">
          <h4 className="section-label">Thời gian khởi hành</h4>
          <div className="time-grid">
            {TIME_OPTIONS.map((t) => (
              <div
                key={t.id}
                className={`time-box ${filter[FilterKey.TIME_RANGES].includes(t.id) ? "active" : ""}`}
                onClick={() => handleToggle(FilterKey.TIME_RANGES, t.id)}
              >
                <span className="time-name">{t.label}</span>
                <small>{t.from} - {t.to}</small>
              </div>
            ))}
          </div>

          <div className="price-header">
            <h4 className="section-label">Khoảng giá</h4>
            <span className="price-limit">0 - 3.000.000đ/vé</span>
          </div>

          <PriceRangeSection
            min={PRICE_CONFIG.MIN}
            max={PRICE_CONFIG.MAX}
            step={PRICE_CONFIG.STEP}
            initialValues={[filter.minPrice, filter.maxPrice]}
            onValueChangeFinished={handlePriceChangeFinished}
          />

          <h4 className="section-label">Nhà xe</h4>
          <div className="operator-list">
            {operators.map((op) => (
              <div key={op.name} className="operator-item" onClick={() => handleToggle(FilterKey.OPERATORS, op.name)}>
                <div className="operator-left">
                  <img className="operator-logo" src={op.image} alt={op.name} />
                  <span className="operator-name">{op.name}</span>
                </div>
                <img src={filter[FilterKey.OPERATORS].includes(op.name) ? icSelected : icSelect} alt="status" />
              </div>
            ))}
          </div>

          <h4 className="section-label">Loại xe</h4>
          <div className="operator-list">
            {vehicleTypes.map((v) => (
              <div key={v} className="operator-item" onClick={() => handleToggle(FilterKey.VEHICLE_TYPES, v)}>
                <span className="vehicle-name-text">{v}</span>
                <img src={filter[FilterKey.VEHICLE_TYPES].includes(v) ? icSelected : icSelect} alt="status" />
              </div>
            ))}
          </div>
        </div>

        <div className="filter-footer">
          <button className="clear" onClick={handleReset}>Xóa lọc</button>
          <button className="apply" onClick={() => onApply(filter)}>
            Áp dụng {filteredTripsCount > 0 ? `(${filteredTripsCount})` : ""}
          </button>
        </div>
      </div>
    </div>
  );
}