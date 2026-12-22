export interface StudentUserDTO {
  id: string;
  fullName: string;
  collegeEmail: string;
  phone: string;
  collegeName: string;
  hostelGate: string;
  isStudentVerified: boolean;
  familyCode: string;
}

export interface ParentUserDTO {
  id: string;
  fullName: string;
  relation: string;
  phone: string;
  isPhoneVerified: boolean;
  linkedStudentId: string | null;
  linkedStudent?: StudentUserDTO | null;
}

export interface CareDropItemDTO {
  id: string;
  dropId: string;
  vertical: string; // FOOD | INSTAMART | DINEOUT
  title: string;
  subtitle: string;
  restaurantOrStore: string;
  price: number;
  mrp: number;
  proteinGrams: number;
  calories: number;
  isEatRight: boolean;
  included: boolean;
  icon: string;
}

export interface FulfillmentStepDTO {
  id: string;
  dropId: string;
  track: string; // FOOD_TRACK | INSTAMART_TRACK
  label: string;
  sublabel: string;
  timestamp: string | null;
  completed: boolean;
  sortOrder: number;
}

export interface CareDropDTO {
  id: string;
  studentId: string | null;
  studentName: string;
  hostelGate: string;
  campusName: string;
  goalType: string;
  initiatedBy: string; // STUDENT_REQUEST | PARENT_SURPRISE
  isFiveDayPass: boolean;
  passDaysTotal: number;
  passDaysUsed: number;
  status: string; // DRAFT | SENT_TO_PARENT | PAID | SPLIT_DISPATCHED | AT_GATE | DELIVERED
  totalAmount: number;
  dineCashBonus: number;
  parentName: string;
  parentNote: string;
  paymentRef: string | null;
  gateOtp: string;
  createdAt: string;
  updatedAt: string;
  items: CareDropItemDTO[];
  fulfillmentSteps: FulfillmentStepDTO[];
}

export interface OAuthStatusDTO {
  connected: boolean;
  isExpired: boolean;
  clientId: string | null;
  selectedAddressId: string;
  selectedAddressLabel: string;
  mode: "LIVE_MCP" | "SANDBOX_FALLBACK";
}

export interface McpTraceDTO {
  id: string;
  timestamp: string;
  endpoint: string;
  toolName: string;
  addressId: string;
  latencyMs: number;
  mode: "LIVE_MCP" | "SANDBOX_FALLBACK";
  requestPayload: Record<string, unknown>;
  responsePayload: Record<string, unknown>;
}
