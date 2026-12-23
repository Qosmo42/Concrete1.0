import { useEffect, useRef, useState } from "react";
import styles from "./EnquiryForm.module.css";

const initialForm = {
  name: "",
  age: "",
  phone: "",
  email: "",
  course: "",
  followUpDate: "",
  status: "Interested",
  remarks: "",
};

const EnquiryForm = ({ onClose, onSubmit, initialData }) => {
  const [formData, setFormData] = useState(initialForm);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Prevent multiple submissions before React re-renders
  const submissionLock = useRef(false);

  const isEditing = Boolean(initialData);

  useEffect(() => {
    if (initialData) {
      setFormData({
        ...initialForm,
        ...initialData,
        age: initialData.age?.toString() || "",
      });
    } else {
      setFormData(initialForm);
    }
  }, [initialData]);

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Ignore repeated submissions
    if (submissionLock.current) return;

    submissionLock.current = true;
    setIsSubmitting(true);

    try {
      await onSubmit({
        ...formData,
        age: Number(formData.age),
      });
    } catch (error) {
      console.error("Form submission failed:", error);
    } finally {
      submissionLock.current = false;
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    if (isSubmitting) return;
    onClose();
  };

  return (
    <div
      className={styles.overlay}
      onMouseDown={handleClose}
    >
      <div
        className={styles.modal}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className={styles.modalHeader}>
          <div>
            <h2>{isEditing ? "Edit Enquiry" : "New Enquiry"}</h2>

            <p>
              {isEditing
                ? "Update the student's information below."
                : "Enter the student's information below."}
            </p>
          </div>

          <button
            type="button"
            className={styles.closeBtn}
            onClick={handleClose}
            disabled={isSubmitting}
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className={styles.formGrid}>
            <div className={styles.formGroup}>
              <label>Student Name *</label>

              <input
                name="name"
                value={formData.name}
                onChange={handleChange}
                placeholder="Enter full name"
                required
                disabled={isSubmitting}
              />
            </div>

            <div className={styles.formGroup}>
              <label>Age *</label>

              <input
                type="number"
                name="age"
                value={formData.age}
                onChange={handleChange}
                placeholder="Enter age"
                min="1"
                max="100"
                required
                disabled={isSubmitting}
              />
            </div>

            <div className={styles.formGroup}>
              <label>Phone Number *</label>

              <input
                type="tel"
                name="phone"
                value={formData.phone}
                onChange={handleChange}
                placeholder="10-digit phone number"
                pattern="[0-9]{10}"
                maxLength="10"
                required
                disabled={isSubmitting}
              />
            </div>

            <div className={styles.formGroup}>
              <label>Email Address</label>

              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="student@example.com"
                disabled={isSubmitting}
              />
            </div>

            <div className={styles.formGroup}>
              <label>Course *</label>

              <select
                name="course"
                value={formData.course}
                onChange={handleChange}
                required
                disabled={isSubmitting}
              >
                <option value="">Select course</option>
                <option value="Graphic Design">Graphic Design</option>
                <option value="VFX">VFX</option>
                <option value="Motion Graphics">Motion Graphics</option>
              </select>
            </div>

            <div className={styles.formGroup}>
              <label>Enquiry Status</label>

              <select
                name="status"
                value={formData.status}
                onChange={handleChange}
                disabled={isSubmitting}
              >
                <option value="Interested">Interested</option>
                <option value="Follow up">Follow up</option>
                <option value="Confirmed">Confirmed</option>
                <option value="Not interested">Not interested</option>
                <option value="On hold">On hold</option>
              </select>
            </div>

            <div className={styles.formGroup}>
              <label>Follow-up Date</label>

              <input
                type="date"
                name="followUpDate"
                value={formData.followUpDate || ""}
                onChange={handleChange}
                disabled={isSubmitting}
              />
            </div>

            <div className={`${styles.formGroup} ${styles.fullWidth}`}>
              <label>Remarks</label>

              <textarea
                name="remarks"
                value={formData.remarks}
                onChange={handleChange}
                placeholder="Additional information..."
                rows="3"
                disabled={isSubmitting}
              />
            </div>
          </div>

          <div className={styles.formActions}>
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={handleClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>

            <button
              type="submit"
              className={styles.submitBtn}
              disabled={isSubmitting}
            >
              {isSubmitting
                ? "Saving..."
                : isEditing
                  ? "Update Enquiry"
                  : "Save Enquiry"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default EnquiryForm;