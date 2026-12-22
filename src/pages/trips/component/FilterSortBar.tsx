import arrowIcon from "../../../assets/ic_arrow.svg";
import filterGreyIcon from "../../../assets/ic_filter_grey.svg";
import filterWhiteIcon from "../../../assets/ic_filter_white.svg";

interface Props {
  sort: string;   // Giá trị sort hiện tại, ví dụ "time_asc", "price_desc", để biết đang sắp xếp theo gì và chiều nào
  hasFilter: boolean;   // Có đang áp dụng bộ lọc nào hay không, để đổi màu icon cho phù hợp
  onToggleSort: (type: string) => void;
  onOpenFilter: () => void;
}

export const FilterSortBar = ({ sort, hasFilter, onToggleSort, onOpenFilter }: Props) => {
  const sortOptions = [
    { type: "time", label: "Giờ chạy" },
    { type: "price", label: "Giá vé" },
    { type: "rating", label: "Đánh giá" },
  ];

  return (
    <div className="filter-bar">
      <div className="sort-buttons">
        {sortOptions.map((opt) => {
          const isSorted = sort.startsWith(opt.type);
          return (
            <button
              key={opt.type}    // Giúp định danh rõ phần nào thay đổi
              className={isSorted ? "active-sort" : ""}
              onClick={() => onToggleSort(opt.type)}
            >
              {opt.label}
              {isSorted && (
                <img 
                  src={arrowIcon} 
                  alt="sort" 
                  className={sort.endsWith("asc") ? "icon-asc" : "icon-desc"} 
                />
              )}
            </button>
          );
        })}
      </div>
      <button 
        className={`btn-filter ${hasFilter ? "active" : ""}`} 
        onClick={onOpenFilter}
      >
        Lọc <img src={hasFilter ? filterWhiteIcon : filterGreyIcon} alt="filter" />
      </button>
    </div>
  );
};

export default FilterSortBar;