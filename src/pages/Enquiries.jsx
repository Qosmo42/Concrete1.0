import { useEffect, useMemo, useState } from "react";
import {
  createEnquiry,
  updateEnquiry,
  deleteEnquiry,
  getAllData,
} from "../services/api";
import { normalizeData } from "../utils/normalizeData";

import EnquiryTable from "../components/EnquiryTable";
import EnquiryForm from "../components/EnquiryForm";
import ConfirmDialog from "../components/ConfirmDialog";
import HistoryDialog from "../components/HistoryDialog";

import styles from "./Enquiries.module.css";

const Enquiries = ({
  enquiries,
  setEnquiries,
  currentEmployee,
  onViewStudent,
  onStatusChange,
  updatingStatusId,
  initialStatusFilter,
  openAddForm,
}) => {
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("All Courses");
  const [statusFilter, setStatusFilter] = useState("All Statuses");

  const [showForm, setShowForm] = useState(false);
  const [editingEnquiry, setEditingEnquiry] = useState(null);

  const [deletingEnquiry, setDeletingEnquiry] = useState(null);
  const [historyEnquiry, setHistoryEnquiry] = useState(null);

  const [notification, setNotification] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Apply dashboard filter when opening the page
  useEffect(() => {
    setStatusFilter(initialStatusFilter || "All Statuses");
    setSearch("");
    setCourseFilter("All Courses");
  }, [initialStatusFilter]);

  useEffect(() => {
    if (openAddForm) {
      setEditingEnquiry(null);
      setShowForm(true);
    }
  }, [openAddForm]);

  // NOTIFICATION
  const showNotification = (type, title, message) => {
    setNotification({ type, title, message });

    setTimeout(() => {
      setNotification(null);
    }, 4000);
  };

  // FILTER ENQUIRIES
  const filteredEnquiries = useMemo(() => {
    return enquiries.filter((student) => {
      const searchValue = search.toLowerCase();

      const matchesSearch = [
        student.id,
        student.name,
        student.phone,
        student.email,
      ].some((value) =>
        String(value || "")
          .toLowerCase()
          .includes(searchValue),
      );

      const matchesCourse =
        courseFilter === "All Courses" || student.course === courseFilter;

      const matchesStatus =
        statusFilter === "All Statuses" || student.status === statusFilter;

      return matchesSearch && matchesCourse && matchesStatus;
    });
  }, [enquiries, search, courseFilter, statusFilter]);

  // CREATE / EDIT ENQUIRY
  const handleSaveEnquiry = async (formData) => {
    const isEditing = Boolean(editingEnquiry);

    try {
      if (isEditing) {
        // UPDATE EXISTING ENQUIRY
        const payload = {
          employeeId: currentEmployee.id,
          updates: {
            studentName: formData.name.trim(),
            age: formData.age ? Number(formData.age) : "",
            phone: String(formData.phone ?? "").trim(),
            email: formData.email.trim(),
            course: formData.course,
            status: formData.status,
            followUpDetails: formData.remarks.trim(),
            followUpDate: formData.followUpDate || "",
          },
        };

        await updateEnquiry(editingEnquiry.id, payload);

        closeForm();

        showNotification(
          "success",
          "Enquiry Updated Successfully",
          `${formData.name} details have been updated.`,
        );
      } else {
        // CREATE NEW ENQUIRY
        const payload = {
          studentName: formData.name.trim(),
          age: formData.age ? Number(formData.age) : "",
          phone: String(formData.phone ?? "").trim(),
          email: formData.email.trim(),
          course: formData.course,
          status: formData.status,
          totalFees: 0,
          followUpDetails: formData.remarks.trim(),
          followUpDate: formData.followUpDate || "",
          receivedById: currentEmployee.id,
        };

        const result = await createEnquiry(payload);

        const studentId =
          result.data?.studentId || result.studentId || "Created successfully";

        closeForm();

        showNotification(
          "success",
          "Enquiry Created Successfully",
          `Student ID: ${studentId}`,
        );
      }
    } catch (error) {
      console.error("Enquiry save failed:", error);

      showNotification(
        "error",
        isEditing ? "Unable to Update Enquiry" : "Unable to Create Enquiry",
        error.message || "Something went wrong.",
      );

      return;
    }

    // Refresh separately after successful save
    try {
      const apiData = await getAllData();
      const normalizedData = normalizeData(apiData);

      setEnquiries(normalizedData.enquiries);
    } catch (refreshError) {
      console.error(
        "Enquiry saved successfully, but refreshing data failed:",
        refreshError,
      );

      showNotification(
        "error",
        "Refresh Failed",
        "The enquiry was saved, but the latest data could not be loaded. Please refresh the page.",
      );
    }
  };

  // EDIT ENQUIRY
  const handleEdit = (student) => {
    setEditingEnquiry(student);
    setShowForm(true);
  };

  // CLOSE FORM
  const closeForm = () => {
    setShowForm(false);
    setEditingEnquiry(null);
  };

  // DELETE ENQUIRY
  const handleDelete = (student) => {
    setDeletingEnquiry(student);
  };

  const confirmDelete = async () => {
    if (!deletingEnquiry || isDeleting) return;

    const student = deletingEnquiry;

    setIsDeleting(true);

    try {
      // Delete enquiry from Google Sheets
      await deleteEnquiry(student.id, currentEmployee.id);

      setDeletingEnquiry(null);

      showNotification(
        "success",
        "Enquiry Deleted Successfully",
        `${student.name} has been deleted.`,
      );
    } catch (error) {
      console.error("Enquiry deletion failed:", error);

      showNotification(
        "error",
        "Unable to Delete Enquiry",
        error.message || "Something went wrong.",
      );

      setIsDeleting(false);
      return;
    }

    // Refresh separately
    try {
      const apiData = await getAllData();
      const normalizedData = normalizeData(apiData);

      setEnquiries(normalizedData.enquiries);
    } catch (refreshError) {
      console.error(
        "Enquiry deleted, but refreshing data failed:",
        refreshError,
      );

      showNotification(
        "error",
        "Refresh Failed",
        "The enquiry was deleted successfully, but the list could not be refreshed. Please reload the page.",
      );
    } finally {
      setIsDeleting(false);
    }
  };
  return (
    <div className={styles.enquiriesPage}>
      {/* NOTIFICATION */}
      {notification && (
        <div className={styles.toast}>
          <div className={styles.toastIcon}>
            {notification.type === "success" ? "✓" : "!"}
          </div>

          <div className={styles.toastContent}>
            <h4>{notification.title}</h4>
            <p>{notification.message}</p>
          </div>

          <button
            className={styles.toastClose}
            onClick={() => setNotification(null)}
            aria-label="Dismiss notification"
          >
            ×
          </button>
        </div>
      )}

      <div className={styles.pageHeading}>
        <div>
          <h2>All Enquiries</h2>
          <p>Manage and track all student enquiries.</p>
        </div>

        <button
          className={styles.addButton}
          onClick={() => {
            setEditingEnquiry(null);
            setShowForm(true);
          }}
        >
          + Add New Enquiry
        </button>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.searchBox}>
          <span>⌕</span>

          <input
            type="text"
            placeholder="Search name, student ID, phone or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
        >
          <option>All Courses</option>
          <option>Graphic Design</option>
          <option>VFX</option>
          <option>Motion Graphics</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option>All Statuses</option>
          <option>Interested</option>
          <option>Follow up</option>
          <option>Confirmed</option>
          <option>Not interested</option>
          <option>On hold</option>
        </select>
      </div>

      <div className={styles.resultsInfo}>
        Showing <strong>{filteredEnquiries.length}</strong> of{" "}
        <strong>{enquiries.length}</strong> enquiries
      </div>

      <EnquiryTable
        enquiries={filteredEnquiries}
        onStatusChange={onStatusChange}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onHistory={setHistoryEnquiry}
        onViewStudent={onViewStudent}
        updatingStatusId={updatingStatusId}
      />

      {showForm && (
        <EnquiryForm
          onClose={closeForm}
          onSubmit={handleSaveEnquiry}
          initialData={editingEnquiry}
        />
      )}

      {deletingEnquiry && (
        <ConfirmDialog
          student={deletingEnquiry}
          onCancel={() => {
            if (!isDeleting) setDeletingEnquiry(null);
          }}
          onConfirm={confirmDelete}
          isDeleting={isDeleting}
        />
      )}

      {historyEnquiry && (
        <HistoryDialog
          student={
            enquiries.find((item) => item.id === historyEnquiry.id) ||
            historyEnquiry
          }
          onClose={() => setHistoryEnquiry(null)}
        />
      )}
    </div>
  );
};

export default Enquiries;
