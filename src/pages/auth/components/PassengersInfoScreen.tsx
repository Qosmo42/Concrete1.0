import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { auth, db } from "../../../config/firebase";
import { collection, addDoc, getDocs, doc, deleteDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { useStatusBar } from "../../../hooks/useStatusBar";
import { CustomAlert } from "../../../components/Alert/CustomAlert";
import backIcon from "../../../assets/ic_back.svg";
import "./PassengersInfoScreen.scss";

interface PassengerInfo {
    id: string;
    fullName: string;
    phone: string;
    email?: string;
}

export default function PassengersInfoScreen() {
    useStatusBar('light', '#ffffff');
    const navigate = useNavigate();

    const [passengers, setPassengers] = useState<PassengerInfo[]>([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [modalInfo, setModalInfo] = useState<{ isOpen: boolean; message: string }>({
        isOpen: false,
        message: "",
    });

    const [showModalForm, setShowModalForm] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [fullName, setFullName] = useState("");
    const [phone, setPhone] = useState("");
    const [email, setEmail] = useState("");

    // State quản lý việc xác nhận xóa (thay thế cho window.confirm)
    const [deleteId, setDeleteId] = useState<string | null>(null);

    const showAlert = (message: string) => {
        setModalInfo({ isOpen: true, message });
    };

    const fetchPassengers = async () => {
        if (!auth.currentUser) {
            setLoading(false);
            return;
        }

        try {
            setLoading(true);
            const passengersRef = collection(db, "user", auth.currentUser.uid, "frequentPassengers");
            const snapshot = await getDocs(passengersRef);
            const list: PassengerInfo[] = snapshot.docs.map((docItem) => ({
                id: docItem.id,
                ...docItem.data(),
            })) as PassengerInfo[];
            setPassengers(list);
        } catch (error) {
            console.error("Lỗi khi tải thông tin thường dùng:", error);
            showAlert("Không thể tải danh sách thông tin. Vui lòng thử lại sau.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchPassengers();
    }, []);

    const handleOpenAdd = () => {
        setEditingId(null);
        setFullName("");
        setPhone("");
        setEmail("");
        setShowModalForm(true);
    };

    const handleOpenEdit = (item: PassengerInfo) => {
        setEditingId(item.id);
        setFullName(item.fullName);
        setPhone(item.phone);
        setEmail(item.email || "");
        setShowModalForm(true);
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        
        if (!auth.currentUser) {
            showAlert("Vui lòng đăng nhập lại để thực hiện chức năng này!");
            return;
        }

        if (!fullName.trim() || !phone.trim()) {
            showAlert("Vui lòng nhập đầy đủ Họ tên và Số điện thoại!");
            return;
        }

        const cleanPhone = phone.trim();
        const phoneRegex = /^0[0-9]{9}$/;
        if (!phoneRegex.test(cleanPhone)) {
            showAlert("Số điện thoại không hợp lệ! SĐT phải bắt đầu bằng số 0 và có đúng 10 chữ số.");
            return;
        }

        try {
            setSubmitting(true);
            const collectionRef = collection(db, "user", auth.currentUser.uid, "frequentPassengers");

            if (editingId) {
                const docRef = doc(collectionRef, editingId);
                await updateDoc(docRef, {
                    fullName: fullName.trim(),
                    phone: cleanPhone,
                    email: email.trim(),
                });
                showAlert("Cập nhật thông tin thành công!");
            } else {
                await addDoc(collectionRef, {
                    fullName: fullName.trim(),
                    phone: cleanPhone,
                    email: email.trim(),
                    createdAt: serverTimestamp(),
                });
                showAlert("Thêm thông tin thành công!");
            }

            setShowModalForm(false);
            fetchPassengers();
        } catch (error: any) {
            console.error("Lỗi khi lưu thông tin lên Firestore:", error);
            showAlert(`Lưu thất bại: ${error.message || "Đã xảy ra lỗi hệ thống"}`);
        } finally {
            setSubmitting(false);
        }
    };

    // Thực hiện xóa sau khi người dùng bấm xác nhận trên modal tùy chỉnh
    const confirmDelete = async () => {
        if (!auth.currentUser || !deleteId) return;

        try {
            const docRef = doc(db, "user", auth.currentUser.uid, "frequentPassengers", deleteId);
            await deleteDoc(docRef);
            setDeleteId(null);
            showAlert("Đã xóa thành công!");
            fetchPassengers();
        } catch (error) {
            console.error("Lỗi khi xóa:", error);
            setDeleteId(null);
            showAlert("Không thể xóa thông tin lúc này.");
        }
    };

    return (
        <div className="passengers-info-page">
            <div className="page-header">
                <button onClick={() => navigate(-1)} className="btn-back">
                    <img src={backIcon} alt="back" />
                </button>
                <h3>Thông tin thường dùng</h3>
                <button className="btn-add-header" onClick={handleOpenAdd}>
                    + Thêm
                </button>
            </div>

            <div className="content-container">
                {loading ? (
                    <div className="loading-state">Đang tải danh sách...</div>
                ) : passengers.length === 0 ? (
                    <div className="empty-state">
                        <p>Chưa có thông tin hành khách nào được lưu.</p>
                        <button className="btn-primary" onClick={handleOpenAdd}>
                            Thêm thông tin ngay
                        </button>
                    </div>
                ) : (
                    <div className="passenger-list">
                        {passengers.map((item) => (
                            <div className="passenger-card" key={item.id}>
                                <div className="card-info">
                                    <h4 className="passenger-name">{item.fullName}</h4>
                                    <p className="passenger-detail"><span>Số điện thoại:</span> {item.phone}</p>
                                    {item.email && <p className="passenger-detail"><span>Email:</span> {item.email}</p>}
                                </div>
                                <div className="card-actions">
                                    <button className="btn-edit" onClick={() => handleOpenEdit(item)}>Sửa</button>
                                    {/* Mở modal xác nhận tùy chỉnh thay vì window.confirm */}
                                    <button className="btn-delete" onClick={() => setDeleteId(item.id)}>Xóa</button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Modal Form Thêm/Sửa */}
            {showModalForm && (
                <div className="modal-overlay">
                    <div className="modal-content">
                        <h3>{editingId ? "Sửa thông tin" : "Thêm thông tin hành khách"}</h3>
                        <form onSubmit={handleSave}>
                            <div className="form-group">
                                <label>Họ và tên *</label>
                                <input
                                    type="text"
                                    placeholder="Nhập họ và tên đầy đủ"
                                    value={fullName}
                                    onChange={(e) => setFullName(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="form-group">
                                <label>Số điện thoại *</label>
                                <input
                                    type="tel"
                                    placeholder="Nhập số điện thoại (10 chữ số)"
                                    maxLength={10}
                                    value={phone}
                                    onChange={(e) => setPhone(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="form-group">
                                <label>Email (Không bắt buộc)</label>
                                <input
                                    type="email"
                                    placeholder="Nhập email nhận vé"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                />
                            </div>
                            <div className="modal-actions">
                                <button 
                                    type="button" 
                                    className="btn-cancel" 
                                    onClick={() => setShowModalForm(false)}
                                    disabled={submitting}
                                >
                                    Hủy
                                </button>
                                <button type="submit" className="btn-submit" disabled={submitting}>
                                    {submitting ? "Đang lưu..." : "Lưu"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal Xác Nhận Xóa tùy chỉnh */}
            {deleteId && (
                <div className="modal-overlay">
                    <div className="modal-content confirm-modal">
                        <h3>Xác nhận xóa</h3>
                        <p>Bạn có chắc chắn muốn xóa thông tin này không?</p>
                        <div className="modal-actions">
                            <button 
                                type="button" 
                                className="btn-cancel" 
                                onClick={() => setDeleteId(null)}
                            >
                                Hủy
                            </button>
                            <button 
                                type="button" 
                                className="btn-danger" 
                                onClick={confirmDelete}
                            >
                                Xóa
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <CustomAlert
                isOpen={modalInfo.isOpen}
                message={modalInfo.message}
                onClose={() => setModalInfo({ isOpen: false, message: "" })}
            />
        </div>
    );
}