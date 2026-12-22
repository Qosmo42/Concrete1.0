import { BrowserRouter, Routes, Route } from "react-router-dom";
import Home from "./pages/home/HomeScreen";
import Login from "./pages/auth/components/LoginScreen";
import Signup from "./pages/auth/components/SignupScreen";
import ForgotPass from "./pages/auth/components/ForgotPasswordScreen";
import PassengerInfoScreen from "./pages/auth/components/PassengersInfoScreen";
import SearchResultsPage from "./components/SearchBar/SearchResultsPage";
import Profile from "./pages/auth/components/ProfileScreen";
import Booking from "./pages/booking/BookingScreen"
import TicketDetailScreen from "./pages/tickets/components/TicketDetailScreen";
import TicketPublicViewScreen from "./pages/tickets/components/TicketPublicViewScreen";
import TicketLookupScreen from "./pages/tickets/components/TicketLookupScreen";
import VoucherScreen from "./pages/auth/components/VoucherScreen";
import BottomBar from "./components/BottomSheet/BottomBar";
import TripList from "./pages/trips/TripScreen";
import MyTickets from "./pages/tickets/MyTicketsScreen";



export default function App() {
  
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/tickets" element={<MyTickets/>} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/passenger-info" element={<PassengerInfoScreen />} />
        <Route path="/search-results" element={<SearchResultsPage />} />
        <Route path="/forgotpass" element={<ForgotPass />} />
        <Route path="/booking/:id" element={<Booking />} />
        <Route path="/vouchers" element={<VoucherScreen />} />
        <Route path="/ticket-detail/:id" element={<TicketDetailScreen />} />
        <Route path="/ticket-view/:id" element={<TicketPublicViewScreen />} />
        <Route path="/lookup-ticket" element={<TicketLookupScreen />} />
        <Route path="/trips" element={<TripList />} />

      </Routes>

      <BottomBar />
    </BrowserRouter>
  );
}
