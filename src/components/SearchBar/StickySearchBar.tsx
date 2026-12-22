// StickySearchBar.tsx
import { useState, useEffect, useRef } from "react";
import type { ChangeEvent, KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom"; // Thêm hook điều hướng
import "./StickySearchBar.scss";
import { FaSearch, FaMapMarkerAlt } from "react-icons/fa";

import locationData from "../../data/locchuyenxe.json";

interface LocationItem {
  merchant_end_point_name?: string;
  [key: string]: unknown;
}

interface LocationDataStructure {
  json?: {
    coreData?: {
      data?: LocationItem[];
    };
  };
}

export default function StickySearchBar() {
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState<boolean>(false);
  
  const navigate = useNavigate(); // Khởi tạo navigate
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Hàm chuyển hướng sang trang kết quả
  const handleSearch = (destination: string) => {
    if (!destination.trim()) return;
    setShowSuggestions(false);
    // Chuyển hướng sang trang kết quả và truyền từ khóa qua query string
    navigate(`/search-results?destination=${encodeURIComponent(destination)}`);
  };

  const selectSuggestion = (destination: string) => {
    setSearchTerm(destination);
    handleSearch(destination);
  };

  // Xử lý khi người dùng bấm phím Enter trên ô input
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      handleSearch(searchTerm);
    }
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchTerm(value);

    const typedData = locationData as LocationDataStructure;
    const dataArray = typedData.json?.coreData?.data || [];

    if (value.trim().length > 0 && Array.isArray(dataArray)) {
      const uniqueDestinations = [
        ...new Set(
          dataArray
            .map((item) => item.merchant_end_point_name)
            .filter((name): name is string => !!name)
        ),
      ] as string[];

      const filtered = uniqueDestinations.filter((loc) =>
        loc.toLowerCase().includes(value.toLowerCase())
      );

      setSuggestions(filtered.slice(0, 6));
      setShowSuggestions(true);
    } else {
      setShowSuggestions(false);
    }
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="sticky-search-wrapper" ref={wrapperRef}>
      <div className="sticky-search">
        <FaSearch className="icon" onClick={() => handleSearch(searchTerm)} style={{ cursor: "pointer" }} />

        <input
          type="text"
          placeholder="Bạn muốn đi đâu?"
          value={searchTerm}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown} // Lắng nghe phím Enter
          onFocus={() => searchTerm && setShowSuggestions(true)}
        />

        <FaMapMarkerAlt className="icon right" />

        {showSuggestions && suggestions.length > 0 && (
          <ul className="suggestions-list">
            {suggestions.map((loc, index) => (
              <li key={index} onClick={() => selectSuggestion(loc)}>
                <FaMapMarkerAlt className="suggestion-icon" />
                <span>{loc}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}