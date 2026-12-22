import { doc, setDoc, arrayUnion, arrayRemove } from "firebase/firestore";
import { auth, db } from "../config/firebase";
import { useUserProfile } from "./useUserProfile";

export const useFavorite = (tripId: string) => {
  const profile = useUserProfile();

  const isFavorite = !!profile?.favorites?.includes(tripId);    // Kiểm tra xem tripId có nằm trong danh sách yêu thích của người dùng hay không, nếu có thì trả về true, ngược lại trả về false

  const toggleFavorite = async (e?: React.MouseEvent) => {
    e?.stopPropagation(); 
    if (!auth.currentUser) return alert("Vui lòng đăng nhập");    // Nếu người dùng chưa đăng nhập mà cố gắng tương tác với chức năng yêu thích, sẽ hiển thị thông báo yêu cầu đăng nhập thay vì thực hiện thao tác yêu thích

    const ref = doc(db, "users", auth.currentUser.uid);   // Tham chiếu đến tài liệu người dùng trong Firestore dựa trên UID của người dùng hiện tại
    
    try {
      await setDoc(ref, {   // Chỉ cập nhật trường favorites bằng cách thêm hoặc xóa tripId tránh ghi đè toàn bộ tài liệu người dùng
        favorites: isFavorite ? arrayRemove(tripId) : arrayUnion(tripId),   // Tự động thêm hoặc xóa ngay trên firestore mà không cần phải lấy toàn bộ danh sách về
      }, { merge: true });
    } catch (error) {
      console.error("Lỗi khi cập nhật yêu thích:", error);
    }
  };

  return { isFavorite, toggleFavorite };
};