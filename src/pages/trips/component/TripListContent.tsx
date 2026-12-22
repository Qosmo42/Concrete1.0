import React from "react";
// import { RefObject } from "react";
import TripItemCard from "./TripItemCard";
import { TripItemSkeleton } from "./TripItemSkeleton";
import type { Trip } from "../../../types/Trip";

interface Props {
  isLoading: boolean;
  trips: Trip[];
  totalCount: number;
  visibleCount: number;
  loaderRef: React.RefObject<HTMLDivElement | null>;
}

const TripListContent = ({ isLoading, trips, totalCount, visibleCount, loaderRef }: Props) => {
  if (isLoading) {
    return (
      <div className="trip-items-container">
        {Array.from({ length: 3 }).map((_, i) => <TripItemSkeleton key={i} />)}
      </div>
    );
  }

  return (
    <div className="trip-items-container">
      {trips.map((trip) => <TripItemCard key={trip.uuid} trip={trip} />)}
      
      {totalCount === 0 && <p className="no-trip-text">Không có chuyến cho ngày này</p>}

      {totalCount > visibleCount && (
        <div ref={loaderRef} className="load-more-loader">
          <p className="loading-text">Đang tải thêm chuyến xe...</p>
        </div>
      )}
    </div>
  );
};

export default TripListContent;