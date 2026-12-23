import { useEffect, useMemo, useState } from "react";
import styles from "./FollowUps.module.css";

const todayKey = () => {
  const now = new Date();

  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

const dateKey = (value) => {
  if (!value) return "";

  const raw = String(value).trim();

  // Preserve date-only values without timezone conversion
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw;
  }

  // Convert timestamps into the user's local calendar date
  const parsed = new Date(raw);

  if (Number.isNaN(parsed.getTime())) return "";

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const day = String(parsed.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const formatDate = (value) => {
  const key = dateKey(value);

  if (!key) return "—";

  const [year, month, day] = key.split("-").map(Number);

  return new Date(year, month - 1, day).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const FollowUps = ({
  enquiries,
  currentEmployee,
  onAddFollowUp,
  onUpdateFollowUpStatus,
  initialFilter,
  openAddForm,
}) => {
  const [activeFilter, setActiveFilter] = useState("All");
  useEffect(() => {
    setActiveFilter(initialFilter || "All");
    setSearch("");
  }, [initialFilter]);

  useEffect(() => {
    if (openAddForm) {
      resetForm();
      setShowForm(true);
    }
  }, [openAddForm]);
  const [search, setSearch] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState("");

  const [followUpDate, setFollowUpDate] = useState(todayKey());
  const [details, setDetails] = useState("");
  const [nextFollowUpDate, setNextFollowUpDate] = useState("");

  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const today = todayKey();

  // Collect all follow-ups
  const allFollowUps = useMemo(() => {
    return enquiries
      .flatMap((student) =>
        (student.followUps || []).map((item) => ({
          ...item,
          studentId: item.studentId || student.id,
          studentName: student.name,
          course: student.course,
          employeeName: item.employeeName || "—",

          status:
            item.status || (item.nextFollowUpDate ? "Pending" : "Completed"),
        })),
      )
      .sort((a, b) => {
        const aDate = dateKey(
          a.nextFollowUpDate || a.followUpDate || a.createdAt,
        );

        const bDate = dateKey(
          b.nextFollowUpDate || b.followUpDate || b.createdAt,
        );

        return bDate.localeCompare(aDate);
      });
  }, [enquiries]);

  // Summary counts
  const counts = useMemo(() => {
    const pending = allFollowUps.filter((item) => item.status === "Pending");

    return {
      All: allFollowUps.length,

      Today: pending.filter((item) => dateKey(item.nextFollowUpDate) === today)
        .length,

      Upcoming: pending.filter((item) => {
        const next = dateKey(item.nextFollowUpDate);
        return next && next > today;
      }).length,

      Overdue: pending.filter((item) => {
        const next = dateKey(item.nextFollowUpDate);
        return next && next < today;
      }).length,

      Pending: pending.length,

      Completed: allFollowUps.filter((item) => item.status === "Completed")
        .length,

      Cancelled: allFollowUps.filter((item) => item.status === "Cancelled")
        .length,
    };
  }, [allFollowUps, today]);

  // Search and filtering
  const visibleFollowUps = allFollowUps.filter((item) => {
    const next = dateKey(item.nextFollowUpDate);

    const matchesFilter =
      activeFilter === "All" ||
      (activeFilter === "Today" &&
        item.status === "Pending" &&
        next === today) ||
      (activeFilter === "Upcoming" &&
        item.status === "Pending" &&
        next &&
        next > today) ||
      (activeFilter === "Overdue" &&
        item.status === "Pending" &&
        next &&
        next < today) ||
      item.status === activeFilter;

    const query = search.trim().toLowerCase();

    const matchesSearch =
      !query ||
      [
        item.studentName,
        item.studentId,
        item.course,
        item.followUpDetails,
        item.employeeName,
      ].some((value) =>
        String(value || "")
          .toLowerCase()
          .includes(query),
      );

    return matchesFilter && matchesSearch;
  });

  const resetForm = () => {
    setSelectedStudentId("");
    setFollowUpDate(todayKey());
    setDetails("");
    setNextFollowUpDate("");
    setError("");
  };

  // Save follow-up
  const handleSubmit = async (event) => {
    event.preventDefault();

    if (saving) return;

    if (!selectedStudentId) {
      setError("Please select a student.");
      return;
    }

    if (!details.trim()) {
      setError("Please enter the follow-up conversation details.");
      return;
    }

    if (nextFollowUpDate && nextFollowUpDate < followUpDate) {
      setError(
        "The next follow-up date cannot be earlier than the conversation date.",
      );
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
      await onAddFollowUp({
        studentId: selectedStudentId,
        employeeId: currentEmployee.id,
        followUpDate,
        followUpDetails: details.trim(),
        nextFollowUpDate,
      });

      resetForm();
      setShowForm(false);
      setNotice("Follow-up saved successfully.");

      window.setTimeout(() => setNotice(""), 3500);
    } catch (err) {
      setError(
        err.message || "Unable to save this follow-up. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  // Update follow-up status
  const handleStatusChange = async (item, status) => {
    if (updatingId) return;

    setUpdatingId(item.followUpId);
    setError("");
    setNotice("");

    try {
      await onUpdateFollowUpStatus(item.followUpId, status);

      setNotice(`Follow-up marked as ${status.toLowerCase()}.`);

      window.setTimeout(() => setNotice(""), 3500);
    } catch (err) {
      setError(err.message || "Unable to update follow-up status.");
    } finally {
      setUpdatingId("");
    }
  };

  return (
    <div className={styles.page}>
      {/* Page heading */}
      <div className={styles.heading}>
        <div>
          <h2>Follow-up Management</h2>
          <p>
            Track student conversations and keep the next follow-up on schedule.
          </p>
        </div>

        <button
          className={styles.primaryButton}
          onClick={() => {
            resetForm();
            setShowForm(true);
          }}
        >
          + Add Follow-up
        </button>
      </div>

      {notice && <div className={styles.successNotice}>✓ {notice}</div>}

      {error && <div className={styles.formError}>{error}</div>}

      {/* Summary cards */}
      <div className={styles.summaryGrid}>
        {[
          { label: "Total Follow-ups", value: counts.All, key: "All" },
          { label: "Due Today", value: counts.Today, key: "Today" },
          { label: "Upcoming", value: counts.Upcoming, key: "Upcoming" },
          { label: "Overdue", value: counts.Overdue, key: "Overdue" },
        ].map((card) => (
          <button
            type="button"
            key={card.key}
            className={`${styles.summaryCard} ${
              activeFilter === card.key ? styles.summaryActive : ""
            }`}
            onClick={() => setActiveFilter(card.key)}
          >
            <span>{card.label}</span>
            <strong>{card.value}</strong>
          </button>
        ))}
      </div>

      {/* Follow-up records */}
      <section className={styles.listCard}>
        <div className={styles.listHeader}>
          <div>
            <h3>Follow-up Records</h3>
            <p>Previous conversations are retained as separate records.</p>
          </div>

          <input
            className={styles.search}
            type="search"
            placeholder="Search student, course or details..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        {/* Filters */}
        <div className={styles.filterRow}>
          {[
            "All",
            "Today",
            "Upcoming",
            "Overdue",
            "Pending",
            "Completed",
            "Cancelled",
          ].map((filter) => (
            <button
              type="button"
              key={filter}
              className={`${styles.filterButton} ${
                activeFilter === filter ? styles.filterActive : ""
              }`}
              onClick={() => setActiveFilter(filter)}
            >
              {filter}
              {["Pending", "Completed", "Cancelled"].includes(filter)
                ? ` (${counts[filter]})`
                : ""}
            </button>
          ))}
        </div>

        {visibleFollowUps.length === 0 ? (
          <div className={styles.emptyState}>
            <span>◷</span>
            <strong>No follow-ups found</strong>
            <p>Try another filter or add a follow-up for a student.</p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>STUDENT</th>
                  <th>CONVERSATION DATE</th>
                  <th>FOLLOW-UP DETAILS</th>
                  <th>HANDLED BY</th>
                  <th>NEXT FOLLOW-UP</th>
                  <th>STATUS</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>

              <tbody>
                {visibleFollowUps.map((item) => {
                  const next = dateKey(item.nextFollowUpDate);

                  const dueClass =
                    item.status !== "Pending"
                      ? styles.normalDue
                      : next && next < today
                        ? styles.overdue
                        : next === today
                          ? styles.dueToday
                          : styles.normalDue;

                  return (
                    <tr
                      key={
                        item.followUpId ||
                        item.id ||
                        `${item.studentId}-${item.createdAt}-${item.followUpDate}`
                      }
                    >
                      <td>
                        <strong>{item.studentName || "Unknown student"}</strong>
                        <span className={styles.subText}>{item.studentId}</span>
                      </td>

                      <td>{formatDate(item.followUpDate || item.createdAt)}</td>

                      <td className={styles.detailsCell}>
                        {item.followUpDetails || "—"}
                      </td>

                      <td>{item.employeeName || "—"}</td>

                      <td>
                        {next ? (
                          <span className={`${styles.dueBadge} ${dueClass}`}>
                            {formatDate(next)}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>

                      <td>
                        <span
                          className={`${styles.statusBadge} ${
                            item.status === "Pending"
                              ? styles.pendingStatus
                              : item.status === "Completed"
                                ? styles.completedStatus
                                : styles.cancelledStatus
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>

                      <td>
                        {item.status === "Pending" ? (
                          <div className={styles.actionButtons}>
                            <button
                              type="button"
                              className={styles.completeButton}
                              disabled={updatingId === item.followUpId}
                              onClick={() =>
                                handleStatusChange(item, "Completed")
                              }
                            >
                              {updatingId === item.followUpId
                                ? "Updating..."
                                : "Complete"}
                            </button>

                            <button
                              type="button"
                              className={styles.cancelFollowUpButton}
                              disabled={updatingId === item.followUpId}
                              onClick={() =>
                                handleStatusChange(item, "Cancelled")
                              }
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add Follow-up modal */}
      {showForm && (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setShowForm(false);
            }
          }}
        >
          <section
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="followup-title"
          >
            <div className={styles.modalHeader}>
              <div>
                <h3 id="followup-title">Add Follow-up</h3>
                <p>Record the conversation and schedule the next contact.</p>
              </div>

              <button
                type="button"
                className={styles.closeButton}
                onClick={() => setShowForm(false)}
                disabled={saving}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} className={styles.form}>
              <label>
                Student <span>*</span>
                <select
                  value={selectedStudentId}
                  onChange={(event) => setSelectedStudentId(event.target.value)}
                  disabled={saving}
                >
                  <option value="">Select a student</option>

                  {enquiries.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name} ({student.id})
                    </option>
                  ))}
                </select>
              </label>

              <div className={styles.dateGrid}>
                <label>
                  Conversation date <span>*</span>
                  <input
                    type="date"
                    value={followUpDate}
                    max={todayKey()}
                    onChange={(event) => setFollowUpDate(event.target.value)}
                    disabled={saving}
                    required
                  />
                </label>

                <label>
                  Next follow-up date
                  <input
                    type="date"
                    value={nextFollowUpDate}
                    min={followUpDate}
                    onChange={(event) =>
                      setNextFollowUpDate(event.target.value)
                    }
                    disabled={saving}
                  />
                </label>
              </div>

              <label>
                Conversation details <span>*</span>
                <textarea
                  rows="5"
                  value={details}
                  onChange={(event) => setDetails(event.target.value)}
                  placeholder="What was discussed? What was the student's response?"
                  disabled={saving}
                  required
                />
              </label>

              <div className={styles.employeeNote}>
                Handled by: <strong>{currentEmployee.name}</strong>
              </div>

              {error && <p className={styles.formError}>{error}</p>}

              <div className={styles.formActions}>
                <button
                  type="button"
                  className={styles.cancelButton}
                  onClick={() => setShowForm(false)}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className={styles.primaryButton}
                  disabled={saving}
                >
                  {saving ? "Saving..." : "Save Follow-up"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
};

export default FollowUps;
