import styles from "./Sidebar.module.css";

const Sidebar = ({ activePage, setActivePage }) => {
  const menuItems = [
    { name: "Dashboard", icon: "▦" },
    { name: "All Enquiries", icon: "▤" },
    { name: "Follow-ups", icon: "◷" },
    { name: "Admissions", icon: "✓" },
    { name: "Reports", icon: "▥" },
  ];

  return (
    <aside className={styles.sidebar}>
      <div className={styles.sidebarBrand}>
        <div className={styles.brandLogo}>S.</div>
        <div>
          <h2>SandBox</h2>
        </div>
      </div>

      <div className={styles.sidebarSection}>
        <p className={styles.sidebarLabel}>WORKSPACE</p>

        <nav className={styles.sidebarNav}>
          {menuItems.map((item) => (
            <a
              href="#"
              key={item.name}
              className={`${styles.navItem} ${
                activePage === item.name ? styles.active : ""
              }`}
              onClick={(e) => {
                e.preventDefault();
                setActivePage(item.name);
              }}
            >
              <span className={styles.navIcon}>{item.icon}</span>
              {item.name}
            </a>
          ))}
        </nav>
      </div>

      <div className={styles.sidebarSection}>
        <p className={styles.sidebarLabel}>PREFERENCES</p>

        <a
          href="#"
          className={`${styles.navItem} ${
            activePage === "Settings" ? styles.active : ""
          }`}
          onClick={(e) => {
            e.preventDefault();
            setActivePage("Settings");
          }}
        >
          <span className={styles.navIcon}>⚙</span>
          Settings
        </a>
      </div>

      <div className={styles.sidebarFooter}>
        <div className={styles.sidebarFooterIcon}>S</div>
        <div>
          <strong>SandBox</strong>
          <span>Admission Management</span>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
