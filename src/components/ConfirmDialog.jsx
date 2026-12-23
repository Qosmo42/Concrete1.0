import styles from "./ConfirmDialog.module.css";

const ConfirmDialog = ({ student, onCancel, onConfirm, isDeleting }) => {
  if (!student) return null;

  return (
    <div
      className={styles.overlay}
      onMouseDown={() => !isDeleting && onCancel()}
    >
      <div className={styles.dialog} onMouseDown={(e) => e.stopPropagation()}>
        <div className={styles.warningIcon}>!</div>

        <h2>Delete Enquiry?</h2>

        <p>
          Are you sure you want to delete this enquiry? This action will remove
          the record from the current list.
        </p>

        <div className={styles.studentInfo}>
          <strong>{student.name}</strong>
          <span>{student.id}</span>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.cancelButton}
            onClick={onCancel}
            disabled={isDeleting}
          >
            Cancel
          </button>

          <button
            type="button"
            className={styles.deleteButton}
            onClick={onConfirm}
            disabled={isDeleting}
          >
            {isDeleting ? "Deleting..." : "Delete Enquiry"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDialog;
