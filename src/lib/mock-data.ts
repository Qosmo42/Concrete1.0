export type Vendor = {
  id: string;
  slug: string;
  name: string;
  description: string;
};

export type Product = {
  id: string;
  title: string;
  description: string;
  priceCents: number;
  category: string;
  vendorId: string;
  stock: number;
  icon: string;
};

export const vendors: Vendor[] = [
  {
    id: "v1",
    slug: "campus-books",
    name: "Campus Books",
    description: "Affordable textbooks for university students.",
  },
  {
    id: "v2",
    slug: "tech-hub",
    name: "Tech Hub",
    description: "Electronics and accessories for campus life.",
  },
  {
    id: "v3",
    slug: "student-essentials",
    name: "Student Essentials",
    description: "Stationery, clothing and everyday essentials.",
  },
];

export const products: Product[] = [
  {
    id: "1",
    title: "Calculus Textbook",
    description: "Second-hand calculus textbook in excellent condition.",
    priceCents: 150000,
    category: "books",
    vendorId: "v1",
    stock: 5,
    icon: "📚",
  },
  {
    id: "2",
    title: "Wireless Mouse",
    description: "Comfortable wireless mouse with USB receiver.",
    priceCents: 120000,
    category: "electronics",
    vendorId: "v2",
    stock: 8,
    icon: "🖱️",
  },
  {
    id: "3",
    title: "Notebook Set",
    description: "Set of three high-quality notebooks.",
    priceCents: 45000,
    category: "stationery",
    vendorId: "v3",
    stock: 15,
    icon: "📓",
  },
  {
    id: "4",
    title: "University Hoodie",
    description: "Comfortable university hoodie for everyday wear.",
    priceCents: 250000,
    category: "clothing",
    vendorId: "v3",
    stock: 10,
    icon: "👕",
  },
  {
    id: "5",
    title: "Programming Fundamentals",
    description: "A beginner-friendly programming textbook.",
    priceCents: 180000,
    category: "books",
    vendorId: "v1",
    stock: 3,
    icon: "📖",
  },
  {
    id: "6",
    title: "USB-C Charger",
    description: "Compact USB-C charger for compatible devices.",
    priceCents: 200000,
    category: "electronics",
    vendorId: "v2",
    stock: 6,
    icon: "🔌",
  },
];

export function formatPrice(priceCents: number) {
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 2,
  }).format(priceCents / 100);
}