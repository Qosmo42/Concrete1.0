import styles from "./HistoryDialog.module.css";

const HistoryDialog = ({ student, onClose }) => {
  if (!student) return null;

  const formatDateTime = (date) => {
    if (!date) return "—";

    const parsedDate = new Date(date);

    if (isNaN(parsedDate.getTime())) return date;

    return parsedDate.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  };

  const formatHistoryValue = (field, value) => {
    if (value === null || value === undefined || value === "") {
      return "—";
    }

    const isFollowUpField = /follow.?up/i.test(field || "");

    if (!isFollowUpField) return value;

    const dateString = String(value).trim();

    const isISODate = /^\d{4}-\d{2}-\d{2}(T.*)?$/.test(dateString);

    if (!isISODate) return value;

    const parsedDate = new Date(dateString);

    if (isNaN(parsedDate.getTime())) return value;

    return parsedDate.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  const history = [...(student.history || [])].sort(
    (a, b) => new Date(b.changedAt) - new Date(a.changedAt),
  );

  const getInitials = (name) => {
    if (!name) return "S";

    return String(name)
      .split(" ")
      .map((word) => word[0])
      .join("")
      .toUpperCase();
  };

  const getUniqueEmployees = (entries) => {
    const employees = entries
      .map((entry) => entry.changedBy)
      .filter(
        (name) =>
          name &&
          name !== "Unknown Employee" &&
          name !== "Google Sheets Editor",
      );

    return [...new Set(employees)];
  };

  // 1. Employee who received the enquiry
  const creationEntry = history.find(
    (entry) => entry.field === "Enquiry Created",
  );

  const receivedBy =
    student.receivedBy?.name ||
    student.receivedBy ||
    creationEntry?.changedBy ||
    "Not available";

  // 2. Employees who processed the enquiry
  const followUpPattern = /follow.?up/i;

  const processedEntries = history.filter(
    (entry) =>
      entry.field !== "Enquiry Created" &&
      entry.field !== "Payment Added" &&
      entry.field !== "Enquiry Deleted" &&
      !followUpPattern.test(entry.field || ""),
  );

  const processedBy = getUniqueEmployees(processedEntries);

  // 3. Employees who performed follow-up activities
  const followUpEntries = history.filter((entry) =>
    followUpPattern.test(entry.field || ""),
  );

  const followedUpBy = getUniqueEmployees(followUpEntries);

  const renderEmployeeList = (employees) => {
    if (!employees.length) {
      return <p>—</p>;
    }

    return employees.map((employee) => (
      <div
        key={employee}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          marginTop: "8px",
        }}
      >
        <div className={styles.employeeAvatar}>{getInitials(employee)}</div>

        <span>{employee}</span>
      </div>
    ));
  };

  return (
    <div className={styles.overlay} onMouseDown={onClose}>
      <div className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
        {/* Header */}

        <div className={styles.header}>
          <div>
            <h2>Enquiry History</h2>

            <p>
              Change records for <strong>{student.name}</strong>
            </p>

            <span className={styles.studentId}>{student.id}</span>
          </div>

          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className={styles.historyContent}>
          {/* Employee Activity Summary */}

          <section
            style={{
              padding: "18px",
              marginBottom: "24px",
              border: "1px solid #e5e7eb",
              borderRadius: "12px",
              background: "#fafafa",
            }}
          >
            <h3 style={{ marginTop: 0, marginBottom: "18px" }}>
              Employee Activity Summary
            </h3>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: "20px",
              }}
            >
              {/* Received By */}

              <div>
                <span className={styles.label}>Received By</span>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    marginTop: "10px",
                  }}
                >
                  <div className={styles.employeeAvatar}>
                    {getInitials(receivedBy)}
                  </div>

                  <strong>{receivedBy}</strong>
                </div>
              </div>

              {/* Processed By */}

              <div>
                <span className={styles.label}>Processed By</span>

                {renderEmployeeList(processedBy)}
              </div>

              {/* Followed Up By */}

              <div>
                <span className={styles.label}>Followed Up By</span>

                {renderEmployeeList(followedUpBy)}
              </div>
            </div>
          </section>

          {/* Complete Activity Timeline */}

          <h3 style={{ marginBottom: "18px" }}>Activity Timeline</h3>

          {history.length > 0 ? (
            <div className={styles.historyList}>
              {history.map((entry, index) => (
                <div
                  className={styles.historyItem}
                  key={entry.id || entry.historyId || index}
                >
                  <div className={styles.timeline}>
                    <span className={styles.timelineDot}></span>

                    {index !== history.length - 1 && (
                      <span className={styles.timelineLine}></span>
                    )}
                  </div>

                  <div className={styles.historyCard}>
                    <div className={styles.historyTop}>
                      <strong>{entry.field}</strong>

                      <span>{formatDateTime(entry.changedAt)}</span>
                    </div>

                    <div className={styles.changeDetails}>
                      <div>
                        <span className={styles.label}>Previous Value</span>

                        <p>{formatHistoryValue(entry.field, entry.oldValue)}</p>
                      </div>

                      <div>
                        <span className={styles.label}>New Value</span>

                        <p className={styles.newValue}>
                          {formatHistoryValue(entry.field, entry.newValue)}
                        </p>
                      </div>
                    </div>

                    <div className={styles.changedBy}>
                      <div className={styles.employeeAvatar}>
                        {getInitials(entry.changedBy)}
                      </div>

                      <div>
                        <span className={styles.label}>Changed By</span>

                        <p>{entry.changedBy || "Unknown Employee"}</p>
                      </div>
                    </div>

                    {/* Change Source */}

                    {entry.changeSource && (
                      <div
                        style={{
                          marginTop: "12px",
                          fontSize: "12px",
                          color: "#6b7280",
                        }}
                      >
                        Source: {entry.changeSource}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.emptyHistory}>
              <div className={styles.emptyIcon}>↻</div>

              <h3>No History Available</h3>

              <p>Changes made to this enquiry will appear here.</p>
            </div>
          )}
        </div>

        {/* Footer */}

        <div className={styles.footer}>
          <button
            type="button"
            className={styles.closeFooterButton}
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default HistoryDialog;
