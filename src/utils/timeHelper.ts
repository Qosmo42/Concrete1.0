import moment from "moment";
// Khung giờ
export const TIME_RANGE_MAP: Record<string, { start: number; end: number }> = {
  early: { start: 0, end: 360 },
  morning: { start: 361, end: 720 },
  noon: { start: 721, end: 1080 },
  evening: { start: 1081, end: 1439 },
};
// Chuyển thời gian "HH:mm" thành số phút từ đầu ngày để dễ so sánh
export const timeToMinutes = (time: string) => {
  if (!time) return 0;
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};
// Định dạng thời gian từ phút sang "X giờ Y phút"
export const formatDuration = (min: number) => {
  return `${Math.floor(min / 60)} giờ ${min % 60} phút`;
};
// Định dạng ngày từ "DD-MM-YYYY" sang "YYYY-MM-DD" để dễ so sánh
export const formatToISODate = (dateStr: string) => {
  return moment(dateStr, "DD-MM-YYYY").format("YYYY-MM-DD");
};

/**
 * Logic tách riêng: Lấy ngày mặc định từ danh sách ngày có sẵn
 * Ưu tiên ngày hôm nay, nếu không có thì lấy ngày đầu tiên trong mảng
 */
export const getDefaultSelectedDate = (dates: string[]): string => {
  const today = moment().format("YYYY-MM-DD");
  if (dates.includes(today)) return today;
  return dates.length > 0 ? dates[0] : "";
};