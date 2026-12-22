// Lists, colours and sample records. Sample records are made up for the demo.

export const COLOURS = {
  "Green": ["#C6EFCE", "#006100"], "Amber": ["#FFEB9C", "#9C5700"], "Red": ["#FFC7CE", "#9C0006"],
  "Blue": ["#DDEBF7", "#1F4E78"], "Light Blue": ["#DDEBF7", "#1F4E78"], "Purple": ["#E4DFEC", "#5B2C6F"],
  "Teal": ["#CCF0EE", "#0B5E5B"], "Pink": ["#FCE4EC", "#AD1457"], "Orange": ["#FCE4D6", "#C65911"],
  "Yellow": ["#FFFF99", "#7F6000"], "Brown": ["#EAD7C7", "#6B3E1F"], "Grey": ["#E3E3E3", "#404040"],
  "Dark Green": ["#00B050", "#FFFFFF"], "Dark Red": ["#C00000", "#FFFFFF"], "Navy": ["#1F3864", "#FFFFFF"],
  "Black": ["#262626", "#FFFFFF"],
  "OJAIMI Navy": ["#13426B", "#FFFFFF"], "OJAIMI Red": ["#BD2F2C", "#FFFFFF"], "OJAIMI Green": ["#3D8E5A", "#FFFFFF"],
  "MATCO Navy": ["#13426B", "#FFFFFF"], "MATCO Pink": ["#D67F7D", "#FFFFFF"], "SWANCO Orange": ["#CD7921", "#FFFFFF"],
  "ECB Orange": ["#E47D3C", "#FFFFFF"], "Taihan Blue": ["#4475B3", "#FFFFFF"], "NEP Red": ["#BD2F2C", "#FFFFFF"],
  "MASARAT Gold": ["#F4B334", "#3A2A00"], "TransM Blue": ["#1675A9", "#FFFFFF"],
  "None": ["transparent", "inherit"],
};

// Words the logic depends on. Their colours and Arabic labels can change in Settings, the words can't.
export const REQUEST_TYPES = [
  { name: "New Account", ar: "فتح حساب", result: "Active", colour: "Blue" },
  { name: "Update Account", ar: "تعديل بيانات الحساب", result: "Updated", colour: "Teal" },
  { name: "Add Role", ar: "إضافة صلاحية", result: "Granted", colour: "Green" },
  { name: "Remove Role", ar: "سحب صلاحية", result: "Revoked", colour: "Red" },
  { name: "Deactivate Account", ar: "إيقاف حساب", result: "Inactive", colour: "Amber" },
  { name: "Reactivate Account", ar: "إعادة تفعيل حساب", result: "Active", colour: "Purple" },
  { name: "Delete Account", ar: "حذف حساب", result: "Deleted", colour: "Dark Red" },
];
export const REQUEST_STATUSES = [
  { name: "Submitted", ar: "بانتظار الاعتماد", colour: "Purple" },
  { name: "Approved", ar: "معتمد، بانتظار التنفيذ", colour: "Light Blue" },
  { name: "Completed", ar: "منفَّذ في F&O", colour: "Green" },
  { name: "Rejected", ar: "مرفوض", colour: "Red" },
  { name: "Cancelled", ar: "ملغى", colour: "Grey" },
];
export const DECISIONS = [
  { name: "Approved", ar: "موافق", colour: "Green" },
  { name: "Rejected", ar: "مرفوض", colour: "Red" },
  { name: "Cancelled", ar: "ملغى", colour: "Grey" },
];
export const ACCOUNT_STATUSES = [
  { name: "Active", ar: "فعّال", colour: "Green" },
  { name: "Inactive", ar: "غير فعّال", colour: "Amber" },
  { name: "Deleted", ar: "محذوف", colour: "Dark Red" },
];
export const GRANT_STATUSES = [
  { name: "Granted", ar: "ممنوحة", colour: "Green" },
  { name: "Revoked", ar: "مسحوبة", colour: "Dark Red" },
];
export const REVIEW_DECISIONS = [
  { name: "Keep all roles", ar: "إبقاء كل الصلاحيات", colour: "Green" },
  { name: "Remove some roles", ar: "سحب بعض الصلاحيات", colour: "Red" },
];
export const REVIEW_STATUSES = [
  { name: "Overdue", ar: "متأخرة", colour: "Red" },
  { name: "Due in 30 days", ar: "خلال 30 يوماً", colour: "Amber" },
  { name: "OK", ar: "سليمة", colour: "Green" },
];

export function defaultLists() {
  return {
    companies: [
      { code: "OITS", brand: "MATCO", domain: "ojaimi.sa", colour: "MATCO Navy" },
      { code: "OISW", brand: "SWANCO", domain: "ojaimi.sa", colour: "SWANCO Orange" },
      { code: "OINP", brand: "NEP", domain: "ojaimi.sa", colour: "NEP Red" },
      { code: "OIEA", brand: "AL OJAIMI Electrical & Equipment", domain: "ojaimi.sa", colour: "OJAIMI Green" },
      { code: "OIEB", brand: "ECB", domain: "ojaimi.sa", colour: "ECB Orange" },
      { code: "OITM", brand: "TransM", domain: "ojaimi.sa", colour: "TransM Blue" },
      { code: "OIUC", brand: "MASARAT (United Cables)", domain: "ojaimi.sa", colour: "MASARAT Gold" },
      { code: "OIST", brand: "Saudi Taihan", domain: "ojaimi.sa", colour: "Taihan Blue" },
    ],
    departments: [
      ["Finance", "المالية"], ["S&M", "المبيعات والتسويق"], ["MANAGEMENT", "الإدارة"], ["QC", "مراقبة الجودة"],
      ["DESIGN", "التصميم"], ["PROCUREMENT", "المشتريات"], ["HR & PAYROLL", "الموارد البشرية والرواتب"],
      ["PLANNING & PRODUCTION", "التخطيط والإنتاج"], ["IT", "تقنية المعلومات"], ["ERP", "أنظمة ERP"],
      ["BD", "تطوير الأعمال"], ["R&D", "البحث والتطوير"], ["INVENTORY & WAREHOUSE", "المخزون والمستودعات"],
    ].map(([name, ar]) => ({ name, ar, colour: "None" })),
    licenses: [
      ["D365 Finance", "المالية", "Navy"], ["D365 Supply Chain Management", "سلسلة الإمداد", "Teal"],
      ["D365 Human Resources", "الموارد البشرية", "Pink"], ["D365 Commerce", "التجارة", "Orange"],
      ["D365 Project Operations", "إدارة المشاريع", "Purple"], ["Activity", "نشاط", "Blue"],
      ["Team Members", "أعضاء الفريق", "Green"], ["Device", "جهاز", "Brown"], ["Not assigned", "غير محدد", "Grey"],
    ].map(([name, ar, colour]) => ({ name, ar, colour })),
    reasons: [
      ["Go-live migration", "الانتقال عند التشغيل", "OJAIMI Navy"], ["New joiner", "موظف جديد", "None"],
      ["Existing employee, first access", "موظف حالي، أول وصول", "None"],
      ["Transfer between legal entities", "نقل بين الشركات", "None"], ["Job change", "تغيير وظيفة", "None"],
      ["Temporary cover", "تغطية مؤقتة", "None"], ["Project need", "احتياج مشروع", "None"],
      ["Resignation or termination", "استقالة أو إنهاء خدمة", "None"],
      ["Access review finding", "نتيجة مراجعة الصلاحيات", "None"], ["Audit finding", "ملاحظة تدقيق", "None"],
      ["Other", "أخرى", "None"],
    ].map(([name, ar, colour]) => ({ name, ar, colour })),
    risks: [
      { name: "High", ar: "عالي", days: 90, colour: "Red" },
      { name: "Normal", ar: "عادي", days: 180, colour: "Light Blue" },
      { name: "Low", ar: "منخفض", days: 365, colour: "Green" },
      { name: "Not rated", ar: "غير مصنف", days: 180, colour: "Grey" },
    ],
    jobTitles: ["Accountant", "Senior Accountant", "AP Accountant", "Sales Coordinator", "Sales Engineer",
      "Purchasing Officer", "Storekeeper", "Warehouse Supervisor", "Production Planner", "QC Inspector",
      "Design Engineer", "HR Officer", "Payroll Officer", "IT Support", "ERP Engineer", "Department Manager"]
      .map((name) => ({ name })),
    people: ["ERP Manager", "ERP Engineer", "IT Manager", "Finance Manager", "HR Manager", "General Manager",
      "Department Manager"].map((name) => ({ name })),
    roles: [
      ["System administrator", "High"], ["Security administrator", "High"], ["Payroll administrator", "High"],
      ["Chief financial officer", "High"], ["Accounts payable manager", "High"], ["Vendor master maintainer", "High"],
      ["Accounting manager", "Normal"], ["Accounts payable clerk", "Normal"], ["Accounts payable payments clerk", "High"],
      ["Accounts receivable clerk", "Normal"], ["Accounts receivable manager", "Normal"], ["Budget manager", "Normal"],
      ["Purchasing agent", "Normal"], ["Purchasing manager", "Normal"], ["Sales clerk", "Normal"],
      ["Sales manager", "Normal"], ["Human resource manager", "Normal"], ["Production supervisor", "Normal"],
      ["Inventory manager", "Normal"], ["Warehouse manager", "Normal"], ["Warehouse worker", "Low"],
      ["Quality control clerk", "Low"], ["Employee", "Low"],
    ].map(([name, risk]) => ({ name, risk })),
    clashes: [
      { a: "Accounts payable clerk", b: "Vendor master maintainer", why: "Could create a vendor and pay it" },
      { a: "Accounts payable clerk", b: "Accounts payable payments clerk", why: "Could post and pay the same invoice" },
      { a: "Purchasing agent", b: "Accounts payable clerk", why: "Could order and pay for the same purchase" },
      { a: "Security administrator", b: "Accounts payable payments clerk", why: "Could give themselves payment rights" },
      { a: "Payroll administrator", b: "Human resource manager", why: "Could add an employee and pay them" },
    ],
  };
}

export function defaultSettings() {
  return {
    finalApprover: "ERP Manager",
    admin: "ERP Engineer",
    staleDays: 7,
    goLive: "2027-01-01",
  };
}

export function emptyState() {
  return {
    format: "d365-access-control",
    version: 1,
    settings: defaultSettings(),
    lists: defaultLists(),
    requests: [],
    reviews: [],
    counters: { req: 0, rev: 0 },
    log: [],
  };
}

// ---------------------------------------------------------------- sample data
function shift(today, days) {
  const d = new Date(today + "T00:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function sampleState(today) {
  const s = emptyState();
  const t = (n) => shift(today, n);
  const base = { requestedBy: "ERP Engineer", approver: "ERP Manager", doneBy: "ERP Engineer", notes: "" };
  let n = 0;
  const add = (r) => {
    n += 1;
    s.requests.push({
      id: "REQ-" + String(n).padStart(5, "0"),
      empNo: "", nameEn: "", nameAr: "", company: "", dept: "", job: "", manager: "", license: "",
      username: "", userId: "", reason: "", lineManager: "", decision: "", decisionDate: "",
      done: false, doneDate: "", roles: [], ...base, ...r,
    });
  };
  const golive = { reason: "Go-live migration", decision: "Approved" };
  const people = [
    ["E1001", "Ahmed Saleh", "أحمد صالح", "OITS", "Finance", "Senior Accountant", "Finance Manager", "D365 Finance",
      ["Accounting manager", "Budget manager"]],
    ["E1002", "Sara Khalid", "سارة خالد", "OITS", "Finance", "AP Accountant", "Finance Manager", "D365 Finance",
      ["Accounts payable clerk"]],
    ["E1003", "Omar Nasser", "عمر ناصر", "OISW", "PROCUREMENT", "Purchasing Officer", "Department Manager",
      "D365 Supply Chain Management", ["Purchasing agent"]],
    ["E1004", "Lina Haddad", "لينا حداد", "OIUC", "HR & PAYROLL", "Payroll Officer", "HR Manager",
      "D365 Human Resources", ["Payroll administrator"]],
    ["E1005", "Khaled Fares", "خالد فارس", "OIEB", "INVENTORY & WAREHOUSE", "Warehouse Supervisor",
      "Department Manager", "D365 Supply Chain Management", ["Warehouse manager", "Inventory manager"]],
    ["E1006", "Mona Youssef", "منى يوسف", "OIST", "S&M", "Sales Coordinator", "Department Manager",
      "Activity", ["Sales clerk"]],
  ];
  people.forEach(([empNo, nameEn, nameAr, company, dept, job, manager, license, roles]) => add({
    type: "New Account", empNo, nameEn, nameAr, company, dept, job, manager, license, ...golive,
    userId: empNo.toLowerCase(), requestDate: t(-200), lineManager: manager, decisionDate: t(-199),
    done: true, doneDate: t(-198), roles: roles.map((role) => ({ role, entity: "" })),
  }));
  add({ type: "Add Role", empNo: "E1001", reason: "Job change", requestDate: t(-40), lineManager: "Finance Manager",
    decision: "Approved", decisionDate: t(-39), done: true, doneDate: t(-38),
    roles: [{ role: "Accounts receivable manager", entity: "" }, { role: "Accounts receivable clerk", entity: "OISW" }] });
  add({ type: "Remove Role", empNo: "E1005", reason: "Access review finding", requestDate: t(-20),
    lineManager: "Department Manager", decision: "Approved", decisionDate: t(-19), done: true, doneDate: t(-18),
    roles: [{ role: "Inventory manager", entity: "" }] });
  add({ type: "New Account", empNo: "E1007", nameEn: "Yousef Amin", nameAr: "يوسف أمين", company: "OINP", dept: "QC",
    job: "QC Inspector", manager: "Department Manager", license: "Team Members", reason: "New joiner",
    requestDate: t(-3), lineManager: "Department Manager", decision: "Approved", decisionDate: t(-2),
    roles: [{ role: "Quality control clerk", entity: "" }] });
  add({ type: "Add Role", empNo: "E1002", reason: "Temporary cover", requestDate: t(-1),
    lineManager: "Finance Manager", roles: [{ role: "Vendor master maintainer", entity: "" }] });
  add({ type: "Deactivate Account", empNo: "E1006", reason: "Resignation or termination", requestDate: t(-12),
    lineManager: "Department Manager" });
  add({ type: "Update Account", empNo: "E1003", job: "Department Manager", reason: "Job change", requestDate: t(-30),
    lineManager: "Department Manager", decision: "Rejected", decisionDate: t(-29),
    notes: "Promotion not confirmed by HR yet" });
  s.counters.req = n;
  s.reviews.push({ id: "REV-00001", empNo: "E1001", date: t(-60), reviewer: "Finance Manager",
    decision: "Keep all roles", removeRoles: [], notes: "" });
  s.reviews.push({ id: "REV-00002", empNo: "E1005", date: t(-25), reviewer: "Department Manager",
    decision: "Remove some roles", removeRoles: ["E1005|Inventory manager|OIEB"], notes: "Not needed after reorganisation" });
  s.counters.rev = 2;
  s.sample = true;
  return s;
}
