const mockEnquiries = [
  {
    id: "STU-2026-001",
    name: "Rahul Sharma",
    age: 21,
    phone: "9876543210",
    email: "rahul@example.com",
    course: "Graphic Design",
    enquiryDate: "2026-12-10",
    status: "Interested",
    followUpDate: "2026-12-16",
    remarks: "Interested in weekend batches",

    receivedBy: { id: "EMP001", name: "Rahul Sharma" },

    totalFees: 60000,
    payments: [
      {
        id: "PAY001",
        amount: 10000,
        mode: "UPI",
        date: "2026-12-12",
        receivedBy: "Priya Verma",
      },
      {
        id: "PAY002",
        amount: 5000,
        mode: "Cash",
        date: "2026-12-14",
        receivedBy: "Rahul Sharma",
      },
    ],
  },

  {
    id: "STU-2026-002",
    name: "Priya Verma",
    age: 23,
    phone: "9876543211",
    email: "priya@example.com",
    course: "Motion Graphics",
    enquiryDate: "2026-12-11",
    status: "Follow-up",
    followUpDate: "2026-12-15",
    remarks: "Needs course fee details",

    receivedBy: { id: "EMP002", name: "Priya Verma" },

    totalFees: 75000,
    payments: [],
  },

  {
    id: "STU-2026-003",
    name: "Aman Patel",
    age: 20,
    phone: "9876543212",
    email: "aman@example.com",
    course: "VFX",
    enquiryDate: "2026-12-12",
    status: "Admitted",
    followUpDate: "",
    remarks: "Admission completed",

    receivedBy: { id: "EMP003", name: "Amit Patil" },

    totalFees: 90000,
    payments: [
      {
        id: "PAY003",
        amount: 30000,
        mode: "Bank Transfer",
        date: "2026-12-13",
        receivedBy: "Amit Patil",
      },
    ],
  },

  {
    id: "STU-2026-004",
    name: "Sneha Joshi",
    age: 22,
    phone: "9876543213",
    email: "sneha@example.com",
    course: "Graphic Design",
    enquiryDate: "2026-12-12",
    status: "Not Interested",
    followUpDate: "",
    remarks: "Not interested currently",

    receivedBy: { id: "EMP004", name: "Sneha Joshi" },

    totalFees: 60000,
    payments: [],
  },

  {
    id: "STU-2026-005",
    name: "Arjun Mehta",
    age: 24,
    phone: "9876543214",
    email: "arjun@example.com",
    course: "Motion Graphics",
    enquiryDate: "2026-12-13",
    status: "Interested",
    followUpDate: "2026-12-17",
    remarks: "Wants to visit the institute",

    receivedBy: { id: "EMP005", name: "Karan Mehta" },

    totalFees: 75000,
    payments: [],
  },
];

export default mockEnquiries;
