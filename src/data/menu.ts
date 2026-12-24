export type MenuCategory = "klasik" | "bomboloni" | "glaze" | "minuman";

export interface MenuItem {
  id: string;
  name: string;
  category: MenuCategory;
  categoryLabel: string;
  price: number;
  shortDesc: string;
  description: string;
  image: string;
  isFavorite?: boolean;
  sweetness: 1 | 2 | 3;
  allergens: string[];
  nutFree: boolean;
  lowSugar: boolean;
  boxEligible: boolean;
}

export interface BoxConfig {
  id: "box-6" | "box-12";
  size: 6 | 12;
  label: string;
  price: number;
  regularEstimate: number;
  description: string;
}

export interface BatchSlot {
  time: string;
  title: string;
  note: string;
}

export interface Testimonial {
  id: string;
  quote: string;
  name: string;
  role: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const WHATSAPP_NUMBER = "62895345860230";
export const OUTLET_ADDRESS = "Jl. Syekh Mengger jati desa Dukuh";
export const OUTLET_HOURS = "07:00 - 20:00 WIB";

export function formatIDR(amount: number): string {
  return `Rp${new Intl.NumberFormat("id-ID").format(amount)}`;
}

export function getSweetnessLabel(level: 1 | 2 | 3): string {
  if (level === 1) return "Manis Ringan";
  if (level === 2) return "Manis Seimbang";
  return "Manis Kaya";
}

export const MENU_CATEGORIES: { value: "semua" | MenuCategory; label: string }[] = [
  { value: "semua", label: "Semua" },
  { value: "klasik", label: "Klasik Nostalgia" },
  { value: "bomboloni", label: "Bomboloni Isi" },
  { value: "glaze", label: "Glaze Modern" },
  { value: "minuman", label: "Minuman" },
];

export const MENU_ITEMS: MenuItem[] = [
  {
    id: "gula-halus",
    name: "Donat Gula Halus",
    category: "klasik",
    categoryLabel: "Klasik Nostalgia",
    price: 14000,
    shortDesc: "Donat kentang brioche lembut dengan taburan gula salju dingin.",
    description:
      "Resep inti kami yang paling jujur: adonan kentang kukus dan mentega kultur fermentasi 18 jam, digoreng keemasan lalu dibalut gula halus dingin yang meleleh pelan di lidah.",
    image: "/images/gula-halus.jpg",
    isFavorite: true,
    sweetness: 1,
    allergens: ["Terigu", "Telur", "Susu"],
    nutFree: true,
    lowSugar: true,
    boxEligible: true,
  },
  {
    id: "meses-cokelat",
    name: "Cokelat Meses Klasik",
    category: "klasik",
    categoryLabel: "Klasik Nostalgia",
    price: 16000,
    shortDesc: "Olesan krim mentega vanila tipis dengan meses cokelat hitam renyah.",
    description:
      "Penghormatan untuk donat kampung masa kecil dengan standar patisserie modern. Krim mentega kocok ringan memastikan meses cokelat hitam menempel rapi tanpa rasa berminyak.",
    image: "/images/meses-cokelat.jpg",
    sweetness: 2,
    allergens: ["Terigu", "Telur", "Susu"],
    nutFree: true,
    lowSugar: false,
    boxEligible: true,
  },
  {
    id: "keju-susu",
    name: "Keju Susu Gondrong",
    category: "klasik",
    categoryLabel: "Klasik Nostalgia",
    price: 18000,
    shortDesc: "Lapisan susu krim manis gurih dengan parutan keju cheddar melimpah.",
    description:
      "Perpaduan rasa gurih dan manis yang seimbang. Donat brioche hangat diolesi krim susu lembut lalu ditutup parutan keju cheddar tua yang ringan.",
    image: "/images/keju-susu.jpg",
    isFavorite: true,
    sweetness: 2,
    allergens: ["Terigu", "Telur", "Susu"],
    nutFree: true,
    lowSugar: false,
    boxEligible: true,
  },
  {
    id: "bombo-vanila",
    name: "Bomboloni Vanila Susu",
    category: "bomboloni",
    categoryLabel: "Bomboloni Isi",
    price: 20000,
    shortDesc: "Donat bantal tanpa lubang berisi kustar susu vanila Madagaskar.",
    description:
      "Setiap bomboloni diisi sesaat setelah dingin agar tekstur kulit tetap ringan. Kustar susu dimasak perlahan dengan biji vanila asli hingga lembut dan wangi.",
    image: "/images/bombo-vanila.jpg",
    isFavorite: true,
    sweetness: 2,
    allergens: ["Terigu", "Telur", "Susu"],
    nutFree: true,
    lowSugar: false,
    boxEligible: true,
  },
  {
    id: "bombo-cokelat",
    name: "Bomboloni Cokelat Aceh",
    category: "bomboloni",
    categoryLabel: "Bomboloni Isi",
    price: 22000,
    shortDesc: "Isian ganache cokelat hitam 65% asal Aceh yang pekat dan seimbang.",
    description:
      "Dibuat dari kakao single-origin Aceh 65% dan krim segar tanpa pengawet. Pahit cokelat yang bersih menyeimbangkan kelembutan adonan brioche berbalut gula halus.",
    image: "/images/bombo-cokelat.jpg",
    isFavorite: true,
    sweetness: 3,
    allergens: ["Terigu", "Telur", "Susu"],
    nutFree: true,
    lowSugar: false,
    boxEligible: true,
  },
  {
    id: "bombo-pandan",
    name: "Bomboloni Pandan Kaya",
    category: "bomboloni",
    categoryLabel: "Bomboloni Isi",
    price: 20000,
    shortDesc: "Srikaya pandan wangi ekstrak daun suji dengan taburan kelapa sangrai.",
    description:
      "Selai srikaya dimasak dengan sari daun pandan dan suji segar tanpa pewarna buatan, menghasilkan aroma tropis yang hangat dan manis yang ramah.",
    image: "/images/bombo-pandan.jpg",
    sweetness: 2,
    allergens: ["Terigu", "Telur", "Susu"],
    nutFree: true,
    lowSugar: false,
    boxEligible: true,
  },
  {
    id: "glaze-matcha",
    name: "Matcha Uji Glaze",
    category: "glaze",
    categoryLabel: "Glaze Modern",
    price: 21000,
    shortDesc: "Celupan glaze matcha seremonial asal Uji dengan aroma umami bersih.",
    description:
      "Menggunakan bubuk matcha Uji kelas seremonial yang dikocok bersama cokelat putih tipis agar warna hijau tetap cerah dan rasa sepat teh hijaunya terasa autentik.",
    image: "/images/glaze-matcha.jpg",
    isFavorite: true,
    sweetness: 1,
    allergens: ["Terigu", "Telur", "Susu"],
    nutFree: true,
    lowSugar: true,
    boxEligible: true,
  },
  {
    id: "glaze-karamel",
    name: "Karamel Garam Laut",
    category: "glaze",
    categoryLabel: "Glaze Modern",
    price: 20000,
    shortDesc: "Glaze karamel gula gosong dengan serpihan garam laut Bali.",
    description:
      "Gula dimasak hingga titik karamel amber tua lalu dihentikan dengan mentega asin, kemudian ditaburi serpihan garam laut Kusamba agar tiap gigitan terasa kontras.",
    image: "/images/glaze-karamel.jpg",
    sweetness: 2,
    allergens: ["Terigu", "Telur", "Susu"],
    nutFree: true,
    lowSugar: false,
    boxEligible: true,
  },
  {
    id: "glaze-stroberi",
    name: "Stroberi Krim Segar",
    category: "glaze",
    categoryLabel: "Glaze Modern",
    price: 19000,
    shortDesc: "Glaze reduksi buah stroberi asli dengan remah stroberi kering beku.",
    description:
      "Reduksi buah stroberi Bandung segar dipadukan dengan susu krim lembut. Memberi rasa asam manis buah yang segar dan ringan dinikmati siang hari.",
    image: "/images/glaze-stroberi.jpg",
    sweetness: 2,
    allergens: ["Terigu", "Telur", "Susu"],
    nutFree: true,
    lowSugar: true,
    boxEligible: true,
  },
  {
    id: "kopi-susu",
    name: "Es Kopi Susu Tempo",
    category: "minuman",
    categoryLabel: "Minuman",
    price: 24000,
    shortDesc: "Espresso house blend, susu segar dingin, dan gula aren organik.",
    description:
      "Racikan pendamping ideal untuk donat klasik. Menggunakan dua shot espresso biji Arabika Jawa Barat dengan rasa cokelat kacang yang bersih dan manis gula aren yang ringan.",
    image: "/images/kopi-susu.jpg",
    isFavorite: true,
    sweetness: 1,
    allergens: ["Susu"],
    nutFree: true,
    lowSugar: true,
    boxEligible: false,
  },
  {
    id: "matcha-latte",
    name: "Uji Matcha Latte",
    category: "minuman",
    categoryLabel: "Minuman",
    price: 26000,
    shortDesc: "Kocokan matcha Uji dingin di atas susu segar tanpa sirup berlebih.",
    description:
      "Matcha dikocok segar per gelas menggunakan chasen sebelum dituangkan di atas es dan susu dingin, menjaga karakter teh hijau yang lembut dan tidak terlalu manis.",
    image: "/images/matcha-latte.jpg",
    sweetness: 1,
    allergens: ["Susu"],
    nutFree: true,
    lowSugar: true,
    boxEligible: false,
  },
  {
    id: "cokelat-dingin",
    name: "Cokelat Dingin Klasik",
    category: "minuman",
    categoryLabel: "Minuman",
    price: 24000,
    shortDesc: "Cokelat hitam leleh dengan susu dingin dan taburan kakao halus.",
    description:
      "Minuman cokelat pekat tanpa bubuk instan. Cokelat batang dilelehkan bersama susu hangat lalu didinginkan mendadak agar teksturnya tetap kental dan bersih.",
    image: "/images/cokelat-dingin.jpg",
    sweetness: 2,
    allergens: ["Susu"],
    nutFree: true,
    lowSugar: false,
    boxEligible: false,
  },
];

export const DONUT_ITEMS = MENU_ITEMS.filter((item) => item.boxEligible);

export const BOX_CONFIGS: Record<"box-6" | "box-12", BoxConfig> = {
  "box-6": {
    id: "box-6",
    size: 6,
    label: "Kotak Isi 6",
    price: 95000,
    regularEstimate: 115000,
    description: "Pas untuk teman kopi sore atau bingkisan keluarga.",
  },
  "box-12": {
    id: "box-12",
    size: 12,
    label: "Kotak Isi 12",
    price: 175000,
    regularEstimate: 210000,
    description: "Pilihan lengkap untuk rapat kantor, arisan, dan hantaran.",
  },
};

export const BESTSELLER_PRESETS: Record<"box-6" | "box-12", string[]> = {
  "box-6": [
    "gula-halus",
    "keju-susu",
    "bombo-vanila",
    "bombo-cokelat",
    "glaze-matcha",
    "glaze-karamel",
  ],
  "box-12": [
    "gula-halus",
    "gula-halus",
    "meses-cokelat",
    "keju-susu",
    "keju-susu",
    "bombo-vanila",
    "bombo-vanila",
    "bombo-cokelat",
    "bombo-pandan",
    "glaze-matcha",
    "glaze-karamel",
    "glaze-stroberi",
  ],
};

export const BATCH_SCHEDULE: BatchSlot[] = [
  {
    time: "07:00",
    title: "Batch Pagi Pertama",
    note: "Lengkap 9 varian donat klasik, bomboloni, dan glaze.",
  },
  {
    time: "10:30",
    title: "Batch Menjelang Siang",
    note: "Fokus pengisian ulang bomboloni dan pesanan kotak kantor.",
  },
  {
    time: "14:00",
    title: "Batch Kopi Sore",
    note: "Keluar hangat bersama seduhan batch kopi dan matcha.",
  },
  {
    time: "17:30",
    title: "Batch Pulang Kerja",
    note: "Batch terakhir harian hingga persediaan malam habis.",
  },
];

export const TESTIMONIALS: Testimonial[] = [
  {
    id: "testi-1",
    quote:
      "“Teksturnya ringan tapi tetap padat seperti donat kentang jadul. Sampai malam pun adonannya masih empuk tanpa rasa minyak.”",
    name: "Nadia Prameswari",
    role: "Arsitek, Kemang",
  },
  {
    id: "testi-2",
    quote:
      "“Kotak isi 12 selalu jadi andalan rapat pagi di kantor. Bomboloni Cokelat Aceh dan Gula Halus selalu habis paling dulu.”",
    name: "Bagas Prakoso",
    role: "Product Lead, Senopati",
  },
  {
    id: "testi-3",
    quote:
      "“Manisnya pas dan tidak bikin enek. Matcha Uji Glaze dan Es Kopi Susu Tempo jadi paket rutin setiap Sabtu pagi.”",
    name: "Rania Putri",
    role: "Editor Majalah, Bintaro",
  },
  {
    id: "testi-4",
    quote:
      "“Kemasannya rapi untuk kirim bingkisan ke klien. Fitur susun kotak di web memudahkan memilih kombinasi rasa sendiri.”",
    name: "Dimas Wijaya",
    role: "Konsultan Kreatif, Menteng",
  },
];

export const FAQS: FaqItem[] = [
  {
    id: "faq-1",
    question: "Berapa lama donat tetap empuk jika disimpan?",
    answer:
      "Donat paling nikmat disantap pada hari yang sama saat masih hangat atau suhu ruang. Jika tersisa, simpan dalam wadah kedap udara hingga keesokan pagi dan hangatkan 10 detik di microwave sebelum disajikan.",
  },
  {
    id: "faq-2",
    question: "Apakah semua donat dan minuman bersertifikat halal?",
    answer:
      "Seluruh bahan di dapur Donat Tempo menggunakan bahan baku halal tanpa alkohol, tanpa rum, dan tanpa pengawet tambahan. Minyak goreng diganti berkala agar cita rasa tetap bersih.",
  },
  {
    id: "faq-3",
    question: "Bagaimana cara kerja jadwal batch dan pengiriman instan?",
    answer:
      "Anda dapat memilih jam batch terdekat saat checkout. Pesanan yang masuk sebelum jam goreng akan langsung disiapkan dan dikirim menggunakan kurir instan dari Cipete setelah donat dingin stabil.",
  },
  {
    id: "faq-4",
    question: "Apakah bisa memesan banyak kotak untuk acara kantor atau hampers?",
    answer:
      "Bisa. Untuk pemesanan di atas 5 kotak atau kebutuhan kartu ucapan khusus acara perusahaan, silakan lanjutkan melalui tombol WhatsApp setelah menyusun pesanan atau hubungi kami H-1.",
  },
  {
    id: "faq-5",
    question: "Apakah tersedia pilihan tanpa kacang atau tingkat manis lebih rendah?",
    answer:
      "Semua menu kami saat ini bebas kacang (nut-free) dan dibuat di area bebas kacang. Untuk pilihan rasa yang tidak terlalu manis, kami merekomendasikan Donat Gula Halus, Matcha Uji Glaze, dan Stroberi Krim Segar.",
  },
];
