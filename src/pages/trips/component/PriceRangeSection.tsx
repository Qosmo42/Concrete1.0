import { useState, useEffect } from "react";
import RangeSlider from "react-range-slider-input";

interface PriceRangeProps {
  min: number;
  max: number;
  step: number;
  initialValues: [number, number];
  onValueChangeFinished: (values: number[]) => void;
}

export const PriceRangeSection = ({ 
  min, max, step, initialValues, onValueChangeFinished 
}: PriceRangeProps) => {
  // State nội bộ cập nhật lập tức để hiển thị số tiền dưới slider
  const [localValue, setLocalValue] = useState(initialValues);

  // Đồng bộ lại khi Modal cha Reset hoặc đổi initialFilter
  useEffect(() => {
    setLocalValue(initialValues);
  }, [initialValues]);

  // Debounce: Chỉ báo về cha sau khi ngừng kéo 350ms
  useEffect(() => {
    const handler = setTimeout(() => {
      if (localValue[0] !== initialValues[0] || localValue[1] !== initialValues[1]) {
        onValueChangeFinished(localValue);
      }
    }, 350);  // Khi người dùng ngừng kéo 350ms thì mới gọi để lọc dữ liệu
    return () => clearTimeout(handler);
  }, [localValue, onValueChangeFinished, initialValues]);

  return (
    <div className="price-slider-card">
      <div className="slider-container-inner">
        <RangeSlider
          min={min}
          max={max}
          step={step}
          value={localValue}
          onInput={(val: number[]) => setLocalValue([val[0], val[1]])}
        />
        <div className="price-label-row">
          <div className="price-display">
            <span className="price-label"></span>
            <span className="price-value">{localValue[0].toLocaleString()} đ</span>
          </div>
          <div className="price-display text-right">
            <span className="price-label"></span>
            <span className="price-value">{localValue[1].toLocaleString()} đ</span>
          </div>
        </div>
      </div>
    </div>
  );
};