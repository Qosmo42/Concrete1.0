import { useState } from "react";
import styles from "./EmployeeSelectionModal.module.css";

const EmployeeSelectionModal = ({ employees, onContinue }) => {
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");

  const handleContinue = () => {
    if (!selectedEmployeeId) return;

    onContinue(selectedEmployeeId);
  };

  return (
    <div className={styles.overlay}>
      <div className={styles.modal}>
        <div className={styles.icon}>👤</div>

        <h2>Welcome to Sandbox Dashboard</h2>

        <p className={styles.description}>
          Select your name to continue working.
        </p>

        <label htmlFor="employee">Select Employee</label>

        <select
          id="employee"
          value={selectedEmployeeId}
          onChange={(e) => setSelectedEmployeeId(e.target.value)}
        >
          <option value="">Choose your name</option>

          {employees.map((employee) => (
            <option key={employee.id} value={employee.id}>
              {employee.name}
            </option>
          ))}
        </select>

        <button onClick={handleContinue} disabled={!selectedEmployeeId}>
          Continue
        </button>

        <span className={styles.footer}>
          Your selection will be used to track your activities.
        </span>
      </div>
    </div>
  );
};

export default EmployeeSelectionModal;
