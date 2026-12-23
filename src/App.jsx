import { useCallback, useEffect, useState } from "react";
import EmployeeSelectionModal from "./components/EmployeeSelectionModal";

import Login from "./components/Login";
import { loginAdmin, logoutAdmin, getAdminToken } from "./services/api";

import Sidebar from "./components/Sidebar";
import Header from "./components/Header";

import Dashboard from "./pages/Dashboard";
import Enquiries from "./pages/Enquiries";
import StudentDetails from "./pages/StudentDetails";
import FollowUps from "./pages/FollowUps";
import LoadingScreen from "./components/LoadingScreen";
// import EmployeeSelectionModal from "./components/EmployeeSelectionModal";

import {
  Routes,
  Route,
  Navigate,
  useNavigate,
  useLocation,
  useParams,
} from "react-router";

import {
  getAllData,
  addPayment,
  addFollowUp,
  updateFollowUpStatus,
  updateEnquiry,
} from "./services/api";

import { normalizeData } from "./utils/normalizeData";

import "./App.css";

const StudentDetailsRoute = ({
  enquiries,
  currentEmployee,
  onBack,
  onAddPayment,
  onUpdateFees,
}) => {
  const { studentId } = useParams();

  const student = enquiries.find((item) => item.id === studentId);

  if (!student) {
    return (
      <div style={{ padding: "24px" }}>
        Student not found.
        <button onClick={onBack}>Back</button>
      </div>
    );
  }

  return (
    <StudentDetails
      student={student}
      currentEmployee={currentEmployee}
      onBack={onBack}
      onAddPayment={onAddPayment}
      onUpdateFees={onUpdateFees}
    />
  );
};

const fallbackEmployees = [{ id: "EMP001", name: "Tanmay Rasekar" }];

function App() {
  const navigate = useNavigate();
  const location = useLocation();

  const pathToPage = {
    "/dashboard": "Dashboard",
    "/enquiries": "All Enquiries",
    "/follow-ups": "Follow-ups",
    "/admissions": "Admissions",
    "/settings": "Settings",
  };

  const activePage =
    pathToPage[location.pathname] ||
    (location.pathname.startsWith("/students/")
      ? "Student Details"
      : "Dashboard");

  const [enquiries, setEnquiries] = useState([]);
  const [employees, setEmployees] = useState(fallbackEmployees);

  const [loading, setLoading] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [error, setError] = useState("");
  const [updatingStatusId, setUpdatingStatusId] = useState(null);

  const [currentEmployee, setCurrentEmployee] = useState(null);
  const [employeeConfirmed, setEmployeeConfirmed] = useState(false);

  // Dashboard navigation filter
  const [dashboardFilter, setDashboardFilter] = useState(null);
  const [enquiryFormTrigger, setEnquiryFormTrigger] = useState(0);
  const [followUpFormTrigger, setFollowUpFormTrigger] = useState(0);

  // Load application data
  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const apiData = await getAllData();
      const normalizedData = normalizeData(apiData);

      setEnquiries(normalizedData.enquiries);
      setEmployees(normalizedData.employees);
    } catch (err) {
      console.error("Failed to load application data:", err);
      setError(err.message || "Unable to load data from the server.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Admin login
  const handleAdminLogin = async (username, password) => {
    await loginAdmin(username, password);

    try {
      await loadData();
      setIsAuthenticated(true);
    } catch (error) {
      logoutAdmin();
      throw error;
    }
  };

  // Admin logout
  const handleAdminLogout = () => {
    logoutAdmin();

    setIsAuthenticated(false);
    setCurrentEmployee(null);
    setEmployeeConfirmed(false);
    setEnquiries([]);
    setEmployees(fallbackEmployees);

    navigate("/dashboard");
  };

  const handleInitialEmployeeSelect = (employeeId) => {
    const selectedEmployee = employees.find(
      (employee) => employee.id === employeeId,
    );

    if (!selectedEmployee) return;

    setCurrentEmployee(selectedEmployee);
    setEmployeeConfirmed(true);
  };

  // Check existing Admin session on application startup
  useEffect(() => {
    const checkSession = async () => {
      if (!getAdminToken()) {
        setLoading(false);
        setAuthReady(true);
        return;
      }

      try {
        await loadData();
        setIsAuthenticated(true);
      } catch (error) {
        logoutAdmin();
        setIsAuthenticated(false);
      } finally {
        setAuthReady(true);
      }
    };

    checkSession();
  }, [loadData]);

  // Handle expired sessions
  useEffect(() => {
    const handleSessionExpired = () => {
      logoutAdmin();
      setIsAuthenticated(false);
      setCurrentEmployee(null);
      setEmployeeConfirmed(false);
      setEnquiries([]);
      setEmployees(fallbackEmployees);
    };

    window.addEventListener("admin-session-expired", handleSessionExpired);

    return () => {
      window.removeEventListener("admin-session-expired", handleSessionExpired);
    };
  }, []);

  // Change employee
  const handleEmployeeChange = (employeeId) => {
    const selectedEmployee = employees.find(
      (employee) => employee.id === employeeId,
    );

    if (!selectedEmployee) return;

    setCurrentEmployee(selectedEmployee);
  };

  // Navigate from dashboard analytics
  const handleDashboardNavigation = (page, filter = null) => {
    setDashboardFilter(filter);

    const routes = {
      Dashboard: "/dashboard",
      "All Enquiries": "/enquiries",
      "Follow-ups": "/follow-ups",
      Admissions: "/admissions",
      Settings: "/settings",
    };

    navigate(routes[page] || "/dashboard");
  };

  // Handle dashboard quick actions
  const handleQuickAction = (action) => {
    setDashboardFilter(null);

    switch (action) {
      case "addEnquiry":
        setEnquiryFormTrigger((prev) => prev + 1);
        navigate("/enquiries");
        break;

      case "viewEnquiries":
        setEnquiryFormTrigger(0);
        navigate("/enquiries");
        break;

      case "addFollowUp":
        setFollowUpFormTrigger((prev) => prev + 1);
        navigate("/follow-ups");
        break;

      default:
        break;
    }
  };

  // Open student details
  const handleViewStudent = (student, fromPath = location.pathname) => {
    navigate(`/students/${student.id}`, {
      state: {
        from: fromPath,
      },
    });
  };

  // Update enquiry status
  const handleStatusChange = async (studentId, newStatus) => {
    const student = enquiries.find((item) => item.id === studentId);

    if (!student || student.status === newStatus) return;
    if (updatingStatusId !== null) return;

    setUpdatingStatusId(studentId);

    try {
      await updateEnquiry(studentId, {
        employeeId: currentEmployee.id,
        updates: {
          status: newStatus,
        },
      });

      setEnquiries((prev) =>
        prev.map((item) =>
          item.id === studentId ? { ...item, status: newStatus } : item,
        ),
      );

      try {
        const apiData = await getAllData();
        const normalizedData = normalizeData(apiData);
        setEnquiries(normalizedData.enquiries);
      } catch (refreshError) {
        console.error(
          "Status saved, but refreshing data failed:",
          refreshError,
        );
      }
    } catch (error) {
      console.error("Status update failed:", error);
      alert(error.message || "Unable to update enquiry status.");
    } finally {
      setUpdatingStatusId(null);
    }
  };

  // Add follow-up
  const handleAddFollowUp = async (followUp) => {
    await addFollowUp(followUp);

    try {
      const apiData = await getAllData();
      const normalizedData = normalizeData(apiData);
      setEnquiries(normalizedData.enquiries);
    } catch (refreshError) {
      console.error(
        "Follow-up was saved, but refreshing the list failed:",
        refreshError,
      );
    }

    return true;
  };

  // Update follow-up status
  const handleUpdateFollowUpStatus = async (followUpId, status) => {
    await updateFollowUpStatus(followUpId, status, currentEmployee.id);

    try {
      const apiData = await getAllData();
      const normalizedData = normalizeData(apiData);
      setEnquiries(normalizedData.enquiries);
    } catch (refreshError) {
      console.error(
        "Follow-up status saved, but refreshing data failed:",
        refreshError,
      );
    }

    return true;
  };

  // Add payment
  const handleAddPayment = async (studentId, payment) => {
    await addPayment({
      studentId,
      employeeId: currentEmployee.id,
      amount: Number(payment.amount),
      paymentMode: payment.mode,
      paymentDate: payment.date,
    });

    try {
      const apiData = await getAllData();
      const normalizedData = normalizeData(apiData);

      setEnquiries(normalizedData.enquiries);
    } catch (refreshError) {
      console.error("Payment saved, but refreshing data failed:", refreshError);
    }

    return true;
  };

  // Update student course fees
  const handleUpdateFees = async (studentId, newTotalFees) => {
    const student = enquiries.find((item) => item.id === studentId);

    if (!student) {
      throw new Error("Student not found.");
    }

    const totalFees = Number(newTotalFees);

    if (!Number.isFinite(totalFees) || totalFees < 0) {
      throw new Error("Please enter a valid fee amount.");
    }

    const feesPaid = (student.payments || []).reduce(
      (total, payment) => total + Number(payment.amount || 0),
      0,
    );

    if (totalFees < feesPaid) {
      throw new Error(
        "Total course fees cannot be less than the amount already paid.",
      );
    }

    await updateEnquiry(studentId, {
      employeeId: currentEmployee.id,
      updates: {
        totalFees,
      },
    });

    const apiData = await getAllData();
    const normalizedData = normalizeData(apiData);

    setEnquiries(normalizedData.enquiries);

    return true;
  };

  // Render active page
  const renderPage = () => (
    <Routes>
      <Route
        path="/dashboard"
        element={
          <Dashboard
            enquiries={enquiries}
            onNavigate={handleDashboardNavigation}
            onQuickAction={handleQuickAction}
          />
        }
      />

      <Route
        path="/enquiries"
        element={
          <Enquiries
            enquiries={enquiries}
            setEnquiries={setEnquiries}
            currentEmployee={currentEmployee}
            onViewStudent={handleViewStudent}
            onStatusChange={handleStatusChange}
            updatingStatusId={updatingStatusId}
            initialStatusFilter={dashboardFilter}
            openAddForm={enquiryFormTrigger}
          />
        }
      />

      <Route
        path="/follow-ups"
        element={
          <FollowUps
            enquiries={enquiries}
            currentEmployee={currentEmployee}
            onAddFollowUp={handleAddFollowUp}
            onUpdateFollowUpStatus={handleUpdateFollowUpStatus}
            initialFilter={dashboardFilter}
            openAddForm={followUpFormTrigger}
          />
        }
      />

      <Route
        path="/students/:studentId"
        element={
          <StudentDetailsRoute
            enquiries={enquiries}
            currentEmployee={currentEmployee}
            onBack={() => navigate(location.state?.from || "/enquiries")}
            onAddPayment={handleAddPayment}
            onUpdateFees={handleUpdateFees}
          />
        }
      />

      <Route
        path="/admissions"
        element={<div>Admissions page coming soon.</div>}
      />

      <Route path="/settings" element={<div>Settings page coming soon.</div>} />

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
  if (!authReady) {
    return <LoadingScreen />;
  }

  if (!isAuthenticated) {
    return <Login onLogin={handleAdminLogin} />;
  }
  return (
    <div className="app-layout">
      <Sidebar
        activePage={activePage}
        setActivePage={(page) => {
          setDashboardFilter(null);
          setEnquiryFormTrigger(0);
          setFollowUpFormTrigger(0);

          const routes = {
            Dashboard: "/dashboard",
            "All Enquiries": "/enquiries",
            "Follow-ups": "/follow-ups",
            Admissions: "/admissions",
            Settings: "/settings",
          };

          navigate(routes[page] || "/dashboard");
        }}
      />

      <main className="main-content">
        {currentEmployee && (
          <Header
            currentEmployee={currentEmployee}
            employees={employees}
            onEmployeeChange={handleEmployeeChange}
            activePage={activePage}
            onLogout={handleAdminLogout}
          />
        )}

        {loading ? (
          <LoadingScreen />
        ) : error ? (
          <LoadingScreen error={error} onRetry={loadData} />
        ) : !employeeConfirmed ? (
          <EmployeeSelectionModal
            employees={employees}
            onContinue={handleInitialEmployeeSelect}
          />
        ) : (
          renderPage()
        )}
      </main>
    </div>
  );
}

export default App;
