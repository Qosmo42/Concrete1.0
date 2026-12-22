import { useEffect, useState } from "react";
import { db, auth } from "../../../config/firebase";
import { collection, query, where, getDocs, orderBy } from "firebase/firestore";
import type { Ticket } from "../../../types/Trip";
import "./TicketsScreen.scss";


export default function MyTicketsScreen() {
  const [tickets, setTickets] = useState<Ticket[]>([]);   // Khởi tạo state để lưu danh sách vé
  const [loading, setLoading] = useState(true);   // State để quản lý trạng thái tải dữ liệu
  const user = auth.currentUser;    // Lấy thông tin người dùng đang đăng nhập

  useEffect(() => {
    const fetchTickets = async () => {
      if (!user) {    // Nếu người dùng chưa đăng nhập, mặc định là null, không cần truy vấn vé
        setLoading(false);
        return;
      }
      
      try {
        const q = query(
          collection(db, "tickets"),    // Truy vấn collection "tickets" trong Firestore
          where("userId", "==", user.uid),    // Chỉ lấy vé có id trùng với người dùng hiện tại
          orderBy("createdAt", "desc")    // Sắp xếp vé theo thời gian tạo, mới nhất lên đầu
        );
        
        const querySnapshot = await getDocs(q);
        // Ép kiểu dữ liệu khi map
        const list = querySnapshot.docs.map(doc => ({ 
          id: doc.id,     // Lấy id của vé từ Firestore
          ...doc.data()     // Lấy tất cả dữ liệu của vé từ Firestore
        })) as Ticket[];    // Ep kiểu dữ liệu về Ticket[]
        
        setTickets(list);   // Cập nhật danh sách vé mới lấy được
      } catch (error) {
        if (error instanceof Error) {
          console.error("Lỗi lấy vé: ", error.message);
        }
      } finally {
        setLoading(false);    // Dù có lỗi hay không, sau khi hoàn thành việc lấy vé thì đều set loading về false
      }
    };

    fetchTickets();
  }, [user]);   // Chạy lại mỗi khi thông tin người dùng thay đổi (đăng nhập hoặc đăng xuất)

  if (loading) return <div className="loading">Đang tải vé của bạn...</div>;

  return (
    <div className="tickets-page">
      <div className="tickets-header">
        <h3 className="header-title">Vé của tôi</h3>
      </div>

      <div className="tickets-list">
        {tickets.length > 0 ? (   // Nếu có vé, hiển thị danh sách vé
          tickets.map((ticket) => (
            // Mỗi vé sẽ được hiển thị trong một card với thông tin cơ bản như tên xe, ngày đi, giờ chạy và trạng thái
            <div key={ticket.id} className={`ticket-card ${ticket.status}`}>
              <div className="ticket-top">
                <span className="bus-name">{ticket.busName}</span>
                <span className={`status-badge ${ticket.status}`}>
                  {ticket.status === "upcoming" ? "Sắp khởi hành" : "Đã hoàn thành"}
                </span>
              </div>
              <div className="ticket-body">
                <div className="info-row">
                  <span className="label">Ngày đi:</span>
                  <span className="value">{ticket.departureDate}</span>
                </div>
                <div className="info-row">
                  <span className="label">Giờ chạy:</span>
                  <span className="value">{ticket.departureTime}</span>
                </div>
              </div>
              <div className="ticket-footer">
                <button className="btn-detail">Xem chi tiết</button>
              </div>
            </div>
          ))
        ) : (
          <div className="no-tickets">
            <p className="empty-message-text">Bạn chưa có vé nào được đặt.</p>
          </div>
        )}
      </div>
    </div>
  );
}