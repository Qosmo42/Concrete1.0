export type UserRole = "CUSTOMER" | "SELLER" | "ADMIN";

export type OrderStatus = "PENDING" | "CONFIRMED" | "SHIPPED" | "DELIVERED";

export type PaymentMethod = "CARD" | "MOCK_WALLET" | "COD";

export interface ApiEnvelope<T> {
  success: boolean;
  data: T | null;
  message: string;
  error: { code: string; details?: unknown } | null;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl: string | null;
  shippingAddress: string | null;
  createdAt: string;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

export interface Product {
  id: string;
  title: string;
  slug: string;
  description: string;
  price: number;
  category: string;
  imageUrl: string;
  stock: number;
  rating: number;
  reviewCount: number;
  sellerId: string;
  seller?: {
    id: string;
    name: string;
    email: string;
  };
  createdAt: string;
}

export interface ProductListResponse {
  items: Product[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  categories: string[];
}

export interface CartItem {
  id: string;
  userId: string;
  productId: string;
  quantity: number;
  product: Product;
}

export interface CartResponse {
  items: CartItem[];
  itemCount: number;
  subtotal: number;
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  quantity: number;
  unitPrice: number;
  product: Product;
}

export interface Order {
  id: string;
  userId: string;
  status: OrderStatus;
  totalAmount: number;
  shippingName: string;
  shippingAddress: string;
  shippingCity: string;
  shippingPostalCode: string;
  paymentMethod: PaymentMethod;
  paymentRef: string;
  createdAt: string;
  user?: {
    id: string;
    name: string;
    email: string;
  };
  items: OrderItem[];
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  content: string;
  createdAt: string;
  sender: {
    id: string;
    name: string;
    role: UserRole;
    avatarUrl: string | null;
  };
}
