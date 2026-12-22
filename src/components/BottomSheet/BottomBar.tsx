import { NavLink, useLocation } from "react-router-dom";
import {
  FaHome,
  FaBus,
  FaTicketAlt,
  FaUser,
} from "react-icons/fa";
import "./BottomBar.scss";

export default function BottomBar() {
  const location = useLocation();

  // Kiểm tra trang Trip List/ Tickets
  const isTripList = location.pathname === "/trips";
  const isTickets = location.pathname === "/tickets";

  // Kiểm tra trang Booking (khớp động bằng startsWith)
  // Vì URL booking thường có dạng /booking/id nên dùng startsWith
  const isBookingPage = location.pathname.startsWith("/booking");

  // Nếu thuộc một trong 3 trường hợp trên thì không hiển thị BottomBar
  if (isTripList || isBookingPage || isTickets) {
    return null;
  }

  return (
    <nav className="bottom-bar">
      <NavLink 
        to="/" 
        className={({ isActive }) => `tab ${isActive ? "active" : ""}`}
      >
        <FaHome />
        <span>Trang chủ</span>
      </NavLink>

      <NavLink 
        to="/trips" 
        className={({ isActive }) => `tab ${isActive ? "active" : ""}`}
      >
        <FaBus />
        <span>Chuyến xe</span>
      </NavLink>

      <NavLink 
        to="/tickets" 
        className={({ isActive }) => `tab ${isActive ? "active" : ""}`}
      >
        <FaTicketAlt />
        <span>Vé của tôi</span>
      </NavLink>

      <NavLink 
        to="/profile" 
        className={({ isActive }) => `tab ${isActive ? "active" : ""}`}
      >
        <FaUser />
        <span>Tài khoản</span>
      </NavLink>
    </nav>
  );
}