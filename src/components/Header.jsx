import styles from "./Header.module.css";

const Header = ({
  currentEmployee,
  employees,
  onEmployeeChange,
  activePage,
  onLogout,
}) => {
  const currentDate = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const initials = currentEmployee.name
    .split(" ")
    .map((word) => word[0])
    .join("");

  return (
    <header className={styles.dashboardHeader}>
      <div>
        <p className={styles.headerDate}>{currentDate.toUpperCase()}</p>

        <h1>{activePage}</h1>

        <p className={styles.headerSubtitle}>
          Here's what's happening with your admissions today.
        </p>
      </div>

      <div className={styles.headerActions}>
        <button className={styles.notificationBtn} aria-label="Notifications">
          ♧
        </button>

        <div className={styles.employeeSelector}>
          <span>Working as</span>

          <select
            value={currentEmployee.id}
            onChange={(e) => onEmployeeChange(e.target.value)}
            aria-label="Select employee"
          >
            {employees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.userAvatar}>{initials}</div>

        <button
          className={styles.logoutButton}
          onClick={onLogout}
          title="Logout"
        >
          Logout
        </button>
      </div>
    </header>
  );
};

export default Header;
