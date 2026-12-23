import styles from "./EnquiryTable.module.css";

const EnquiryTable = ({
  enquiries,
  onStatusChange,
  onEdit,
  onDelete,
  onHistory,
  onViewStudent,
  updatingStatusId,
}) => {
  const formatDate = (date) => {
    if (!date) return "—";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "—";

    return parsedDate.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  const statuses = [
    "Interested",
    "Follow up",
    "Confirmed",
    "Not interested",
    "On hold",
  ];

  const getStatusClass = (status) => {
    const classMap = {
      Interested: "Interested",
      "Follow up": "Followup",
      Confirmed: "Confirmed",
      "Not interested": "NotInterested",
      "On hold": "OnHold",
    };

    return styles[classMap[status]] || "";
  };

  return (
    <div className={styles.tableWrapper}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>STUDENT ID</th>
            <th>STUDENT DETAILS</th>
            <th>COURSE</th>
            <th>ENQUIRY DATE</th>
            <th>STATUS</th>
            <th>FOLLOW-UP</th>
            <th>ACTIONS</th>
          </tr>
        </thead>

        <tbody>
          {enquiries.length > 0 ? (
            enquiries.map((student) => (
              <tr key={student.id}>
                <td>
                  <button
                    className={styles.studentLink}
                    onClick={() => onViewStudent(student)}
                  >
                    {student.id}
                  </button>
                </td>

                <td>
                  <div className={styles.studentDetails}>
                    <button
                      className={styles.studentNameLink}
                      onClick={() => onViewStudent(student)}
                    >
                      {student.name}
                    </button>

                    <span>{student.phone}</span>
                  </div>
                </td>

                <td>{student.course}</td>

                <td>{formatDate(student.enquiryDate)}</td>

                <td>
                  <div className={styles.statusWrapper}>
                    <select
                      value={student.status}
                      disabled={updatingStatusId !== null}
                      onChange={(e) =>
                        onStatusChange(student.id, e.target.value)
                      }
                      className={`${styles.statusSelect} ${getStatusClass(
                        student.status,
                      )}`}
                    >
                      {statuses.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>

                    {updatingStatusId === student.id && (
                      <span className={styles.statusLoader}>Updating...</span>
                    )}
                  </div>
                </td>

                <td>{formatDate(student.followUpDate)}</td>

                <td>
                  <div className={styles.actionButtons}>
                    <button
                      className={styles.actionButton}
                      onClick={() => onEdit(student)}
                      title="Edit Enquiry"
                      aria-label="Edit Enquiry"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
                      </svg>
                    </button>

                    <button
                      className={`${styles.actionButton} ${styles.deleteButton}`}
                      onClick={() => onDelete(student)}
                      title="Delete Enquiry"
                      aria-label="Delete Enquiry"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M3 6h18" />
                        <path d="M8 6V4h8v2" />
                        <path d="m19 6-1 14H6L5 6" />
                        <path d="M10 11v5M14 11v5" />
                      </svg>
                    </button>

                    <button
                      className={styles.actionButton}
                      onClick={() => onHistory(student)}
                      title="View History"
                      aria-label="View History"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                        <path d="M3 3v5h5" />
                        <path d="M12 7v5l3 2" />
                      </svg>
                    </button>
                  </div>
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan="7" className={styles.emptyState}>
                No enquiries found.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};

export default EnquiryTable;
