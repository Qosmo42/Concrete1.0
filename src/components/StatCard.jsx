import styles from "./StatCard.module.css";

const StatCard = ({ title, value, description, icon, color }) => {
  return (
    <div className={styles.statCard}>
      <div className={styles.statCardTop}>
        <p className={styles.statTitle}>{title}</p>

        <div className={`${styles.statIcon} ${styles[color]}`}>{icon}</div>
      </div>

      <h2>{value}</h2>

      <p className={styles.statDescription}>{description}</p>
    </div>
  );
};

export default StatCard;
