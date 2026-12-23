import styles from "./LoadingScreen.module.css";

const LoadingScreen = () => {
  return (
    <div className={styles.loaderScreen}>
      <div className={styles.loaderContent}>
        <div className={styles.spinner}></div>

        <h3>Loading your workspace...</h3>

        <p>Please wait while we fetch the latest data.</p>
      </div>
    </div>
  );
};

export default LoadingScreen;
