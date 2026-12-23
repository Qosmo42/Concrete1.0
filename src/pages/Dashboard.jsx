import styles from "./Dashboard.module.css";
import StatCard from "../components/StatCard";

const getDateKey = (value) => {
  if (!value) return "";

  const raw = String(value);

  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const getTodayKey = () => {
  const today = new Date();

  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
};

const Dashboard = ({ enquiries = [], onNavigate, onQuickAction }) => {
  // ENQUIRY STATISTICS

  const totalEnquiries = enquiries.length;

  const confirmedAdmissions = enquiries.filter(
    (student) => student.status === "Confirmed",
  ).length;

  // FOLLOW-UP DATA

  const allFollowUps = enquiries.flatMap((student) =>
    (student.followUps || []).map((followUp) => ({
      ...followUp,
      studentName: student.name,
      status: followUp.status || "Pending",
    })),
  );

  const today = getTodayKey();

  const pendingFollowUps = allFollowUps.filter(
    (item) => item.status === "Pending",
  );

  const dueToday = pendingFollowUps.filter(
    (item) => getDateKey(item.nextFollowUpDate) === today,
  ).length;

  const upcomingFollowUps = pendingFollowUps.filter(
    (item) => getDateKey(item.nextFollowUpDate) > today,
  ).length;

  const overdueFollowUps = pendingFollowUps.filter((item) => {
    const date = getDateKey(item.nextFollowUpDate);
    return date && date < today;
  }).length;

  const completedFollowUps = allFollowUps.filter(
    (item) => item.status === "Completed",
  ).length;

  // ENQUIRY STATUS ANALYTICS

  const statusList = [
    { name: "Interested", color: "blue" },
    { name: "Follow up", color: "orange" },
    { name: "Confirmed", color: "green" },
    { name: "Not interested", color: "red" },
    { name: "On hold", color: "purple" },
  ];

  const statusAnalytics = statusList.map((status) => {
    const count = enquiries.filter(
      (student) => student.status === status.name,
    ).length;

    const percentage = totalEnquiries > 0 ? (count / totalEnquiries) * 100 : 0;

    return {
      ...status,
      count,
      percentage,
    };
  });

  const stats = [
    {
      title: "Total Enquiries",
      value: totalEnquiries,
      description: "All recorded enquiries",
      icon: "▤",
      color: "blue",
      filter: null,
    },
    {
      title: "Confirmed Admissions",
      value: confirmedAdmissions,
      description: "Successfully confirmed students",
      icon: "✓",
      color: "green",
      filter: "Confirmed",
    },
    {
      title: "Pending Follow-ups",
      value: pendingFollowUps.length,
      description: "Require further communication",
      icon: "↻",
      color: "orange",
      page: "Follow-ups",
      filter: "Pending",
    },
  ];

  return (
    <div className={styles.dashboardContent}>
      {/* OVERVIEW CARDS */}

      <section className={styles.statsGrid}>
        {stats.map((stat) => (
          <div
            key={stat.title}
            onClick={() =>
              onNavigate?.(stat.page || "All Enquiries", stat.filter || null)
            }
            className={styles.clickableCard}
          >
            <StatCard
              title={stat.title}
              value={stat.value}
              description={stat.description}
              icon={stat.icon}
              color={stat.color}
            />
          </div>
        ))}
      </section>

      {/* WELCOME BANNER */}

      <section className={styles.welcomeBanner}>
        <span>ADMISSIONS OVERVIEW</span>

        <h2>Welcome to your admission workspace.</h2>

        <p>
          Manage student enquiries, track follow-ups and monitor admissions from
          one place.
        </p>

        <div className={styles.bannerDecoration}>S.</div>
      </section>

      {/* ENQUIRY ANALYTICS */}

      <section className={styles.analyticsSection}>
        <div className={styles.sectionHeading}>
          <div>
            <h3>Enquiry Analytics</h3>
            <p>Distribution of enquiries by their current status.</p>
          </div>

          <span className={styles.totalBadge}>{totalEnquiries} Total</span>
        </div>

        <div className={styles.statusList}>
          {statusAnalytics.map((status) => (
            <div
              className={`${styles.statusRow} ${styles.clickableRow}`}
              key={status.name}
              onClick={() => onNavigate?.("All Enquiries", status.name)}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onNavigate?.("All Enquiries", status.name);
                }
              }}
            >
              <div className={styles.statusInfo}>
                <span>{status.name}</span>
                <strong>{status.count}</strong>
              </div>

              <div className={styles.progressTrack}>
                <div
                  className={`${styles.progressBar} ${styles[status.color]}`}
                  style={{ width: `${status.percentage}%` }}
                />
              </div>

              <span className={styles.percentage}>
                {status.percentage.toFixed(1)}%
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* FOLLOW-UP OVERVIEW */}

      <section className={styles.followUpSection}>
        <div className={styles.sectionHeading}>
          <div>
            <h3>Follow-up Overview</h3>
            <p>Track your team's follow-up activity.</p>
          </div>
        </div>

        <div className={styles.followUpGrid}>
          <button
            type="button"
            className={styles.followUpCard}
            onClick={() => onNavigate?.("Follow-ups", "Today")}
          >
            <div className={`${styles.followUpIcon} ${styles.todayIcon}`}>
              ◷
            </div>

            <div>
              <span>Due Today</span>
              <h3>{dueToday}</h3>
            </div>
          </button>

          <button
            type="button"
            className={styles.followUpCard}
            onClick={() => onNavigate?.("Follow-ups", "Upcoming")}
          >
            <div className={`${styles.followUpIcon} ${styles.upcomingIcon}`}>
              ↗
            </div>

            <div>
              <span>Upcoming</span>
              <h3>{upcomingFollowUps}</h3>
            </div>
          </button>

          <button
            type="button"
            className={styles.followUpCard}
            onClick={() => onNavigate?.("Follow-ups", "Overdue")}
          >
            <div className={`${styles.followUpIcon} ${styles.overdueIcon}`}>
              !
            </div>

            <div>
              <span>Overdue</span>
              <h3>{overdueFollowUps}</h3>
            </div>
          </button>

          <button
            type="button"
            className={styles.followUpCard}
            onClick={() => onNavigate?.("Follow-ups", "Completed")}
          >
            <div className={`${styles.followUpIcon} ${styles.completedIcon}`}>
              ✓
            </div>

            <div>
              <span>Completed</span>
              <h3>{completedFollowUps}</h3>
            </div>
          </button>
        </div>
      </section>

      {/* QUICK ACTIONS */}

      <section className={styles.quickActionsSection}>
        <div className={styles.sectionHeading}>
          <div>
            <h3>Quick Actions</h3>
            <p>Quickly access frequently used operations.</p>
          </div>
        </div>

        <div className={styles.quickActionsGrid}>
          <button
            type="button"
            className={styles.quickActionCard}
            onClick={() => onQuickAction?.("addEnquiry")}
          >
            <span className={styles.quickActionIcon}>＋</span>
            <div>
              <strong>Add New Enquiry</strong>
              <p>Register a new student enquiry.</p>
            </div>
            <span className={styles.quickActionArrow}>→</span>
          </button>

          <button
            type="button"
            className={styles.quickActionCard}
            onClick={() => onQuickAction?.("viewEnquiries")}
          >
            <span className={styles.quickActionIcon}>▤</span>
            <div>
              <strong>View All Enquiries</strong>
              <p>Browse and manage student enquiries.</p>
            </div>
            <span className={styles.quickActionArrow}>→</span>
          </button>

          <button
            type="button"
            className={styles.quickActionCard}
            onClick={() => onQuickAction?.("addFollowUp")}
          >
            <span className={styles.quickActionIcon}>↻</span>
            <div>
              <strong>Add Follow-up</strong>
              <p>Record a student conversation.</p>
            </div>
            <span className={styles.quickActionArrow}>→</span>
          </button>
        </div>
      </section>
    </div>
  );
};

export default Dashboard;
