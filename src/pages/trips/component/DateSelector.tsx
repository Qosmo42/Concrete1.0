import React from "react";
import moment from "moment";

interface Props {
  dates: string[];
  selectedDate: string;
  onDateChange: (date: string) => void;
  dateRefs: React.MutableRefObject<Map<string, HTMLDivElement | null>>;
}

const getVietnameseDay = (m: moment.Moment) => {    // moment().day() trả về 0-6, với 0 là Chủ Nhật
  const days = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  return days[m.day()];
};

export const DateSelector = React.memo(({ dates, selectedDate, onDateChange, dateRefs }: Props) => (
  <div className="date-scroll-wrapper">
    <div className="date-scroll">
      {dates.map((d) => {
        const m = moment(d);
        return (
          <div
            key={d}   // Lưu ref của từng ngày vào dateRefs để có thể scroll đến đúng ngày khi cần
            ref={(el) => { dateRefs.current.set(d, el); }}
            className={`date-item ${d === selectedDate ? "active" : ""}`}
            onClick={() => onDateChange(d)}
          >
            <div className="date-dow">{getVietnameseDay(m)}</div>
            <div className="date-day">{m.format("DD/MM")}</div>
          </div>
        );
      })}
    </div>
  </div>
));

export default DateSelector;