// ==========================================
// DATA NORMALIZATION
// ==========================================

function normalizeStatus(status) {
  const statusMap = {
    "Follow-up": "Follow up",
    Admitted: "Confirmed",
    "Not Interested": "Not interested",
    "On Hold": "On hold",
  };

  return statusMap[status] || status;
}
function normalizeDate(value) {
  if (!value) return "";

  const date = new Date(value);

  if (isNaN(date.getTime())) {
    return String(value).slice(0, 10);
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export function normalizeData(apiData = {}) {
  const enquiries = Array.isArray(apiData.enquiries) ? apiData.enquiries : [];

  const payments = Array.isArray(apiData.payments) ? apiData.payments : [];

  const history = Array.isArray(apiData.history) ? apiData.history : [];

  const employees = Array.isArray(apiData.employees) ? apiData.employees : [];

  const followUps = Array.isArray(apiData.followUps) ? apiData.followUps : [];

  // ------------------------------------------
  // EMPLOYEES
  // ------------------------------------------

  const normalizedEmployees = employees
    .filter((employee) => {
      const active = String(employee.isActive).toLowerCase();

      return active === "true" || active === "yes";
    })
    .map((employee) => ({
      id: employee.employeeId,
      name: employee.employeeName,
    }));

  // ------------------------------------------
  // PAYMENTS
  // ------------------------------------------

  const paymentsByStudent = {};

  payments.forEach((payment) => {
    const studentId = payment.studentId;

    if (!paymentsByStudent[studentId]) {
      paymentsByStudent[studentId] = [];
    }

    paymentsByStudent[studentId].push({
      id: payment.paymentId,
      amount: Number(payment.amount) || 0,
      mode: payment.paymentMode,
      date: payment.paymentDate,
      receivedBy: payment.receivedBy,
    });
  });

  // ------------------------------------------
  // HISTORY
  // ------------------------------------------

  const historyByStudent = {};

  history.forEach((entry) => {
    const studentId = entry.studentId;

    if (!historyByStudent[studentId]) {
      historyByStudent[studentId] = [];
    }

    historyByStudent[studentId].push({
      id: entry.historyId,
      field: entry.field,
      oldValue: entry.oldValue,
      newValue: entry.newValue,
      changedBy: entry.changedBy,
      changedById: entry.changedById,
      changedAt: entry.changedAt,
      changeSource: entry.changeSource,
    });
  });

  // ------------------------------------------
  // FOLLOW-UPS
  // ------------------------------------------

  const followUpsByStudent = {};

  followUps.forEach((followUp) => {
    const studentId = followUp.studentId;

    if (!followUpsByStudent[studentId]) {
      followUpsByStudent[studentId] = [];
    }

    followUpsByStudent[studentId].push({
      id: followUp.followUpId,
      followUpId: followUp.followUpId,

      studentId,

      followUpDate: followUp.followUpDate,

      employeeId: followUp.employeeId,
      employeeName: followUp.employeeName,

      followUpDetails: followUp.followUpDetails,

      nextFollowUpDate: followUp.nextFollowUpDate,

      createdAt: followUp.createdAt,

      // Follow-up status
      status:
        followUp.status ||
        (followUp.nextFollowUpDate ? "Pending" : "Completed"),
    });
  });

  // ------------------------------------------
  // ENQUIRIES
  // ------------------------------------------

  const normalizedEnquiries = enquiries.map((enquiry) => {
    const studentId = enquiry.studentId;

    const studentFollowUps = followUpsByStudent[studentId] || [];

    const pendingFollowUps = studentFollowUps.filter(
      (item) => item.status === "Pending" && item.nextFollowUpDate,
    );

    const latestFollowUp = [...pendingFollowUps].sort(
      (a, b) =>
        new Date(b.createdAt || b.followUpDate) -
        new Date(a.createdAt || a.followUpDate),
    )[0];

    const employee = normalizedEmployees.find(
      (item) => item.name === enquiry.receivedBy,
    );

    return {
      id: studentId,

      name: enquiry.studentName,

      // Student information
      age: Number(enquiry.age) || "",
      phone: enquiry.phone,
      email: enquiry.email,
      course: enquiry.course,

      // Enquiry information
      status: normalizeStatus(enquiry.status),

      enquiryDate: enquiry.createdAt,

      followUpDate: normalizeDate(latestFollowUp?.nextFollowUpDate),

      remarks: enquiry.followUpDetails || latestFollowUp?.followUpDetails || "",

      receivedBy: {
        id: employee?.id || "",
        name: enquiry.receivedBy || "",
      },

      // Fee information
      totalFees: Number(enquiry.totalFees) || 0,

      // Related records
      payments: paymentsByStudent[studentId] || [],

      history: historyByStudent[studentId] || [],

      followUps: studentFollowUps,
    };
  });

  return {
    enquiries: normalizedEnquiries,
    employees: normalizedEmployees,
  };
}
