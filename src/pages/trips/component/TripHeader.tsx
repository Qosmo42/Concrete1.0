import backIcon from "../../../assets/ic_back.svg";

interface Props {
  onBack: () => void;
  showClear: boolean;
  onClear: () => void;
}

const TripHeader = ({ onBack, showClear, onClear }: Props) => (
  <div className="trip-list-header">
    <div className="header-left">
      <button className="btn-back" onClick={onBack}>
        <img src={backIcon} alt="back" />
      </button>
      <div className="header-title"><h3>Chọn chuyến đi</h3></div>
    </div>
    {showClear && (
      <span className="clear-filter" onClick={onClear}>Xóa lọc</span>
    )}
  </div>
);

export default TripHeader;