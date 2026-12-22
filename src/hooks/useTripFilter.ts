import { useMemo } from "react";
import { FilterKey, type FilterState } from "../types/FilterEnums";
import {
  timeToMinutes,
  TIME_RANGE_MAP,
  formatToISODate,
} from "../utils/timeHelper";

export interface Trip {
  departure_date: string;
  departure_time: string;
  fare_amount: number;
  vehicle_name: string;
  transport_information?: {
    name: string;
    rating?: number;
  };
}

export const useTripFilter = (
  allTrips: Trip[],
  selectedDate: string,
  filterState: FilterState | null,
  sort: string,
) => {
  return useMemo(() => {
    if (!selectedDate) return [];

    // Lọc theo ngày
    let list = allTrips.filter(
      (t) => formatToISODate(t.departure_date) === selectedDate,
    );

    // Lọc theo các tiêu chí (FilterState)
    if (filterState) {
      list = list.filter((t) => {
        // Lọc theo khoảng giá
        if (
          t.fare_amount < filterState.minPrice ||
          t.fare_amount > filterState.maxPrice
        )
          return false;
        // Lọc theo nhà xe (operator)
        if (
          filterState[FilterKey.OPERATORS].length &&
          !filterState[FilterKey.OPERATORS].includes(
            t.transport_information?.name ?? "",
          )
        )
          return false;
        // Lọc theo loại xe (vehicle type)
        if (
          filterState[FilterKey.VEHICLE_TYPES].length &&
          !filterState[FilterKey.VEHICLE_TYPES].includes(t.vehicle_name)
        )
          return false;
        // Lọc theo khung giờ
        if (filterState[FilterKey.TIME_RANGES].length) {
          const tripMins = timeToMinutes(t.departure_time);  // Chuyển thời gian khởi hành của chuyến xe thành tổng số phút để so sánh
          return filterState[FilterKey.TIME_RANGES].some(
            (r) =>
              tripMins >= TIME_RANGE_MAP[r].start &&
              tripMins <= TIME_RANGE_MAP[r].end,
          );
        }
        return true;
      });
    }

    // Sắp xếp (Sort)
    if (sort) {
      const [type, order] = sort.split("-");
      const isAsc = order === "asc";

      // Sử dụng slice() để tránh làm thay đổi mảng gốc
      list.sort((a, b) => {
        let res = 0;
        // Sắp xếp theo giờ
        if (type === "time") {
          res =
            timeToMinutes(a.departure_time) - timeToMinutes(b.departure_time);
        } 
        // Sắp xếp theo giá
        else if (type === "price") {
          res = a.fare_amount - b.fare_amount;
        } 
        // Sắp xếp theo đánh giá
        else if (type === "rating") {
          res =
            (a.transport_information?.rating ?? 0) -
            (b.transport_information?.rating ?? 0);   // Đảm bảo nếu nhà xe không có đánh giá thì mặc định là 0
        }
        return isAsc ? res : -res;
      });
    }

    return list;
  }, [allTrips, selectedDate, filterState, sort]);
};
