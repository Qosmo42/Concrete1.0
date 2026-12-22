import { useParams, useNavigate } from "react-router-dom";
import data from "../../data/locchuyenxe.json";
import type { Trip } from "../../types/Trip";
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { auth, db } from "../../config/firebase";
import {
  collection,
  doc,
  setDoc,
  onSnapshot,
  runTransaction,
  Timestamp,
} from "firebase/firestore";
import { useStatusBar } from "../../hooks/useStatusBar";
import { SeatSelectionScreen } from "./components/SeatSelectionScreen";
import { PassengerInfoScreen } from "./components/PassengerInfoScreen";
import "./BookingScreen.scss";

const HOLD_DURATION_MS = 5 * 60 * 1000; // Giữ ghế 5 phút

interface SeatHoldInfo {
  holderId: string;
  expiresAt: number;
}

function getHolderId(): string {
  if (auth.currentUser?.uid) return auth.currentUser.uid;
  const key = "booking_guest_holder_id";
  let id = localStorage.getItem(key);
  if (!id) {
    id = `guest_${crypto.randomUUID?.() ?? `${Date.now()}_${Math.random().toString(36).slice(2)}`}`;
    localStorage.setItem(key, id);
  }
  return id;
}

export default function BookingScreen() {
  useStatusBar("light", "#ffffff");
  const { id } = useParams();
  const navigate = useNavigate();

  const trips: Trip[] = data.json.coreData.data;
  const trip = trips.find((t) => t.uuid === id);

  const [step, setStep] = useState<number>(1);
  const [seatCount, setSeatCount] = useState(1);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [selectedSeats, setSelectedSeats] = useState<string[]>([]);
  const [bookedSeats, setBookedSeats] = useState<string[]>([]);
  const [heldSeats, setHeldSeats] = useState<Record<string, SeatHoldInfo>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingSeats, setIsLoadingSeats] = useState(true);

  const holderId = useMemo(() => getHolderId(), []);
  const selectedSeatsRef = useRef<string[]>([]);
  selectedSeatsRef.current = selectedSeats;
  const bookingCompletedRef = useRef(false);

  const vehicleConfig = useMemo(() => {
    if (!trip) return { type: "seat", total: 28, cols: 4, hasDeck: false };
    const vehicleName = (trip.vehicle_name || "").toLowerCase();
    const matchNumber = vehicleName.match(/\d+/);
    const parsedTotal = matchNumber ? parseInt(matchNumber[0], 10) : NaN;

    if (vehicleName.includes("phòng") || vehicleName.includes("cabin")) {
      const total = !isNaN(parsedTotal) ? parsedTotal : 22;
      return { type: "cabin", total, cols: 3, hasDeck: true };
    }
    if (vehicleName.includes("giường") || vehicleName.includes("sleeper")) {
      const total = !isNaN(parsedTotal) ? parsedTotal : 34;
      return { type: "sleeper", total, cols: 3, hasDeck: true };
    }
    if (
      vehicleName.includes("limousine") ||
      vehicleName.includes("sedona") ||
      (!isNaN(parsedTotal) && parsedTotal <= 15)
    ) {
      const total = !isNaN(parsedTotal) ? parsedTotal : 9;
      return { type: "limousine", total, cols: 3, hasDeck: false };
    }
    const total = !isNaN(parsedTotal) ? parsedTotal : 28;
    return { type: "seat", total, cols: 4, hasDeck: false };
  }, [trip]);

  const [activeDeck, setActiveDeck] = useState<"A" | "B">("A");

  const allSeats = useMemo(() => {
    const list: string[] = [];
    if (vehicleConfig.hasDeck) {
      ["A", "B"].forEach((deck) => {
        const countPerDeck = Math.ceil(vehicleConfig.total / 2);
        for (let i = 1; i <= countPerDeck; i++) {
          list.push(`${deck}${i < 10 ? "0" + i : i}`);
        }
      });
    } else {
      for (let i = 1; i <= vehicleConfig.total; i++) {
        list.push(`G${i < 10 ? "0" + i : i}`);
      }
    }
    return list;
  }, [vehicleConfig]);

  // Đồng hồ đếm ngược mỗi giây để hết hạn giữ ghế ngay trên UI
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Giải phóng ghế do chính mình giữ
  const releaseSeats = useCallback(
    async (seatIds: string[]) => {
      if (!id || seatIds.length === 0) return;
      const seatDocRef = doc(db, "trip_seats", id);
      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(seatDocRef);
          if (!snap.exists()) return;
          const currentHeld = (snap.data().heldSeats || {}) as Record<string, SeatHoldInfo>;
          const nextHeld = { ...currentHeld };
          let changed = false;

          for (const s of seatIds) {
            if (nextHeld[s]?.holderId === holderId) {
              delete nextHeld[s];
              changed = true;
            }
          }
          if (changed) {
            tx.update(seatDocRef, { heldSeats: nextHeld, updatedAt: Timestamp.now() });
          }
        });
      } catch (err) {
        console.error("Lỗi nhả ghế giữ:", err);
      }
    },
    [id, holderId]
  );

  // Realtime listener + khởi tạo doc nếu chưa có
  useEffect(() => {
    if (!trip || !id) return;
    const seatDocRef = doc(db, "trip_seats", id);
    let initialized = false;

    const unsubscribe = onSnapshot(
      seatDocRef,
      async (snap) => {
        if (!snap.exists()) {
          if (!initialized) {
            initialized = true;
            const unavailableCount = Math.max(0, vehicleConfig.total - trip.available_seat);
            const shuffled = [...allSeats].sort(() => 0.5 - Math.random());
            const initialBooked = shuffled.slice(0, unavailableCount);
            try {
              await setDoc(seatDocRef, {
                bookedSeats: initialBooked,
                heldSeats: {},
                updatedAt: Timestamp.now(),
              });
            } catch (e) {
              console.error("Lỗi khởi tạo trip_seats:", e);
              setBookedSeats(initialBooked);
              setIsLoadingSeats(false);
            }
          }
          return;
        }

        const dataDoc = snap.data();
        const nextBooked: string[] = dataDoc.bookedSeats || [];
        const rawHeld = (dataDoc.heldSeats || {}) as Record<string, SeatHoldInfo>;
        const currentTime = Date.now();

        // Lọc các ghế đang giữ còn hiệu lực
        const activeHeld: Record<string, SeatHoldInfo> = {};
        for (const [seatId, info] of Object.entries(rawHeld)) {
          if (info && info.expiresAt > currentTime && !nextBooked.includes(seatId)) {
            activeHeld[seatId] = info;
          }
        }

        setBookedSeats(nextBooked);
        setHeldSeats(activeHeld);
        setIsLoadingSeats(false);

        // Nếu ghế mình đang chọn bị người khác đặt hoặc hết hạn giữ -> loại khỏi selectedSeats
        setSelectedSeats((prev) =>
          prev.filter((seatId) => {
            if (nextBooked.includes(seatId)) return false;
            const hold = activeHeld[seatId];
            if (hold && hold.holderId !== holderId) return false;
            return true;
          })
        );
      },
      (error) => {
        console.error("Lỗi realtime ghế:", error);
        setIsLoadingSeats(false);
      }
    );

    return () => {
      unsubscribe();
      if (!bookingCompletedRef.current && selectedSeatsRef.current.length > 0) {
        void releaseSeats(selectedSeatsRef.current);
      }
    };
  }, [id, trip, vehicleConfig, allSeats, holderId, releaseSeats]);

  // Kiểm tra ghế bị người khác giữ (chưa hết hạn)
  const lockedByOthersSeats = useMemo(() => {
    return Object.entries(heldSeats)
      .filter(([seatId, info]) => info.expiresAt > nowMs && info.holderId !== holderId && !bookedSeats.includes(seatId))
      .map(([seatId]) => seatId);
  }, [heldSeats, nowMs, holderId, bookedSeats]);

  // Thời gian giữ ghế còn lại của user hiện tại (ms)
  const holdRemainingMs = useMemo(() => {
    const myExpiries = selectedSeats
      .map((s) => heldSeats[s])
      .filter((h): h is SeatHoldInfo => Boolean(h && h.holderId === holderId && h.expiresAt > nowMs))
      .map((h) => h.expiresAt);
    if (myExpiries.length === 0) return 0;
    return Math.max(0, Math.min(...myExpiries) - nowMs);
  }, [selectedSeats, heldSeats, holderId, nowMs]);

  if (!trip) return <div className="error-state">Không tìm thấy chuyến xe</div>;

  const handleSeatCountChange = (newCount: number) => {
    const currentAvailableCount = Math.max(
      0,
      vehicleConfig.total - new Set([...bookedSeats, ...lockedByOthersSeats]).size
    );
    if (newCount < 1 || newCount > currentAvailableCount) return;
    setSeatCount(newCount);
    if (selectedSeats.length > newCount) {
      const removed = selectedSeats.slice(newCount);
      const kept = selectedSeats.slice(0, newCount);
      setSelectedSeats(kept);
      void releaseSeats(removed);
    }
  };

  // Chọn / bỏ chọn ghế có Transaction chống 2 người giành ghế
  const handleSelectSeat = async (seatId: string) => {
    if (!id) return;
    if (bookedSeats.includes(seatId) || lockedByOthersSeats.includes(seatId)) return;

    const seatDocRef = doc(db, "trip_seats", id);

    // Bỏ chọn -> nhả giữ
    if (selectedSeats.includes(seatId)) {
      setSelectedSeats((prev) => prev.filter((s) => s !== seatId));
      await releaseSeats([seatId]);
      return;
    }

    // Xác định ghế cũ bị đẩy ra nếu đã đủ seatCount
    const seatToEvict = selectedSeats.length >= seatCount ? selectedSeats[0] : null;

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(seatDocRef);
        if (!snap.exists()) throw new Error("NOT_FOUND");

        const dataDoc = snap.data();
        const currentBooked: string[] = dataDoc.bookedSeats || [];
        const currentHeld = { ...((dataDoc.heldSeats || {}) as Record<string, SeatHoldInfo>) };
        const currentTime = Date.now();

        // Dọn hold hết hạn
        for (const [k, v] of Object.entries(currentHeld)) {
          if (!v || v.expiresAt <= currentTime) delete currentHeld[k];
        }

        if (currentBooked.includes(seatId)) {
          throw new Error("SEAT_BOOKED");
        }
        if (currentHeld[seatId] && currentHeld[seatId].holderId !== holderId) {
          throw new Error("SEAT_HELD_BY_OTHER");
        }

        if (seatToEvict && currentHeld[seatToEvict]?.holderId === holderId) {
          delete currentHeld[seatToEvict];
        }

        currentHeld[seatId] = {
          holderId,
          expiresAt: currentTime + HOLD_DURATION_MS,
        };

        tx.update(seatDocRef, {
          heldSeats: currentHeld,
          updatedAt: Timestamp.now(),
        });
      });

      setSelectedSeats((prev) =>
        prev.length >= seatCount ? [...prev.slice(1), seatId] : [...prev, seatId]
      );
    } catch (err: unknown) {
      const code = (err as { message?: string })?.message;
      if (code === "SEAT_BOOKED") {
        alert(`Ghế ${seatId} vừa được người khác đặt. Vui lòng chọn ghế khác.`);
      } else if (code === "SEAT_HELD_BY_OTHER") {
        alert(`Ghế ${seatId} đang được hành khách khác giữ tạm. Vui lòng chọn ghế khác.`);
      } else {
        alert("Không thể giữ ghế lúc này, vui lòng thử lại.");
      }
    }
  };

  // Gia hạn giữ ghế khi sang bước 2 & kiểm tra lại conflict bằng Transaction
  const handleNextStep = async () => {
    if (!id) return;
    if (selectedSeats.length === 0) {
      alert("Vui lòng chọn ít nhất một ghế!");
      return;
    }
    if (selectedSeats.length < seatCount) {
      alert(`Vui lòng chọn đủ ${seatCount} ghế trên sơ đồ (Bạn mới chọn ${selectedSeats.length} ghế)`);
      return;
    }

    const seatDocRef = doc(db, "trip_seats", id);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(seatDocRef);
        if (!snap.exists()) throw new Error("NOT_FOUND");
        const dataDoc = snap.data();
        const currentBooked: string[] = dataDoc.bookedSeats || [];
        const currentHeld = { ...((dataDoc.heldSeats || {}) as Record<string, SeatHoldInfo>) };
        const currentTime = Date.now();

        for (const s of selectedSeats) {
          if (currentBooked.includes(s)) throw new Error(`BOOKED:${s}`);
          const h = currentHeld[s];
          if (h && h.expiresAt > currentTime && h.holderId !== holderId) {
            throw new Error(`HELD:${s}`);
          }
          currentHeld[s] = {
            holderId,
            expiresAt: currentTime + HOLD_DURATION_MS,
          };
        }

        tx.update(seatDocRef, { heldSeats: currentHeld, updatedAt: Timestamp.now() });
      });

      setStep(2);
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || "";
      alert(`Một số ghế bạn chọn không còn khả dụng (${msg}). Vui lòng chọn lại.`);
      setStep(1);
    }
  };

  // Chốt vé bằng Transaction: kiểm tra lại booked/held -> ghi orders -> chuyển held sang booked
  const submitBooking = async () => {
    if (!name.trim() || !phone.trim()) {
      alert("Vui lòng nhập đủ thông tin người đi");
      return;
    }

    try {
      setIsSubmitting(true);
      if (!window.navigator.onLine) throw new Error("OFFLINE");

      const seatDocRef = doc(db, "trip_seats", trip.uuid);
      const orderRef = doc(collection(db, "orders"));

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(seatDocRef);
        if (!snap.exists()) throw new Error("NOT_FOUND");

        const dataDoc = snap.data();
        const currentBooked: string[] = dataDoc.bookedSeats || [];
        const currentHeld = { ...((dataDoc.heldSeats || {}) as Record<string, SeatHoldInfo>) };
        const currentTime = Date.now();

        const conflicts: string[] = [];
        for (const seatId of selectedSeats) {
          if (currentBooked.includes(seatId)) {
            conflicts.push(seatId);
            continue;
          }
          const hold = currentHeld[seatId];
          if (hold && hold.expiresAt > currentTime && hold.holderId !== holderId) {
            conflicts.push(seatId);
          }
        }

        if (conflicts.length > 0) {
          throw new Error(`CONFLICT:${conflicts.join(", ")}`);
        }

        // Xóa ghế đã chốt khỏi heldSeats
        for (const seatId of selectedSeats) {
          delete currentHeld[seatId];
        }

        tx.set(orderRef, {
          userId: auth.currentUser?.uid || null,
          holderId,
          tripId: trip.uuid,
          busName: trip.transport_information?.name || "Nhà xe",
          from: trip.merchant_start_point_name,
          to: trip.merchant_end_point_name,
          departureDate: trip.departure_date,
          departureTime: trip.departure_time,
          dropOffTime: trip.drop_off_time,
          seatCount,
          selectedSeats,
          totalAmount: seatCount * trip.fare_amount,
          customerName: name.trim(),
          customerPhone: phone.trim(),
          createdAt: Timestamp.now(),
          status: "CONFIRMED",
        });

        tx.update(seatDocRef, {
          bookedSeats: Array.from(new Set([...currentBooked, ...selectedSeats])),
          heldSeats: currentHeld,
          updatedAt: Timestamp.now(),
        });
      });

      bookingCompletedRef.current = true;
      navigate("/tickets", { state: { bookingSuccess: true } });
    } catch (error: unknown) {
      const err = error as { message?: string };
      if (err.message === "OFFLINE" || !window.navigator.onLine) {
        alert("Không có kết nối Internet. Vui lòng kiểm tra lại mạng!");
      } else if (err.message?.startsWith("CONFLICT:")) {
        alert(
          `Ghế ${err.message.replace("CONFLICT:", "")} vừa được người khác hoàn tất đặt vé. Vui lòng quay lại chọn ghế khác.`
        );
        setStep(1);
      } else {
        alert("Đã có lỗi xảy ra: " + (err.message || "Vui lòng thử lại"));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const displayedSeats = vehicleConfig.hasDeck
    ? allSeats.filter((s) => s.startsWith(activeDeck))
    : allSeats;

  const currentAvailableSeats = Math.max(
    0,
    vehicleConfig.total - new Set([...bookedSeats, ...lockedByOthersSeats]).size
  );

  const handleBackStep = () => {
    if (step === 2) {
      setStep(1);
    } else {
      void releaseSeats(selectedSeats);
      navigate(-1);
    }
  };

  return (
    <>
      {step === 1 ? (
        <SeatSelectionScreen
          trip={trip}
          vehicleConfig={vehicleConfig}
          seatCount={seatCount}
          selectedSeats={selectedSeats}
          bookedSeats={bookedSeats}
          heldByOthersSeats={lockedByOthersSeats}
          holdRemainingMs={holdRemainingMs}
          isLoadingSeats={isLoadingSeats}
          activeDeck={activeDeck}
          displayedSeats={displayedSeats}
          currentAvailableSeats={currentAvailableSeats}
          onSeatCountChange={handleSeatCountChange}
          onSelectSeat={handleSelectSeat}
          setActiveDeck={setActiveDeck}
          onNext={handleNextStep}
          onBack={handleBackStep}
        />
      ) : (
        <PassengerInfoScreen
          trip={trip}
          seatCount={seatCount}
          selectedSeats={selectedSeats}
          name={name}
          phone={phone}
          setName={setName}
          setPhone={setPhone}
          isSubmitting={isSubmitting}
          onBack={handleBackStep}
          onSubmit={submitBooking}
        />
      )}
    </>
  );
}