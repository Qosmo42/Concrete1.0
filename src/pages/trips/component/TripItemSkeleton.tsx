import "./TripItemSkeleton.scss"

export const TripItemSkeleton = () => (
  <div className="trip-item-card skeleton-card">
    <div className="skeleton-line full"></div>
    <div className="skeleton-group">
      <div className="skeleton-line half"></div>
      <div className="skeleton-line quarter"></div>
    </div>
    <div className="skeleton-footer"></div>
  </div>
);