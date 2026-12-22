export interface ProductSpec {
  label: string;
  value: string;
}

export interface Product {
  id: string;
  slug: string;
  sku: string;
  name: string;
  brand: string;
  category: CategoryId;
  categoryLabel: string;
  price: number;
  comparePrice?: number;
  specLine: string;
  summary: string;
  image: string;
  gallery: string[];
  badge?: "Featured" | "New" | "Corporate" | "Popular";
  inStock: boolean;
  warranty: string;
  specs: ProductSpec[];
  highlights: string[];
}

export type CategoryId =
  | "laptops"
  | "printers"
  | "monitors"
  | "networking"
  | "security"
  | "power"
  | "accessories";

export interface CategoryItem {
  id: CategoryId;
  label: string;
  shortLabel: string;
  countLabel: string;
  icon: "laptop" | "printer" | "monitor" | "network" | "shield" | "zap" | "mouse";
}

export interface HeroSlide {
  id: string;
  eyebrow: string;
  headline: string;
  italicWord: string;
  subline: string;
  image: string;
  specCaption: string;
  primaryCta: { label: string; href: string };
  secondaryCta: { label: string; topic: string };
}

export interface SolutionItem {
  number: string;
  title: string;
  caption: string;
  category: CategoryId;
  topic: string;
}

export const SITE_CONFIG = {
  name: "Tech Tears Ltd.",
  tagline: "Authorized IT Hardware & Enterprise Solutions",
  currency: "GH₵",
  location: "Accra, Ghana",
  address: "Oxford Street, Osu · Accra, Ghana",
  phoneDisplay: "+233 50 000 0000",
  phoneHref: "tel:+233500000000",
  whatsappNumber: "233500000000", // Replace with owner's live WhatsApp number (international format, no +)
  email: "sales@techtearsltd.com",
  hours: {
    weekdays: "Mon – Fri · 08:30 – 18:00",
    saturday: "Saturday · 09:30 – 16:00",
  },
} as const;

export const HERO_SLIDES: HeroSlide[] = [
  {
    id: "computing",
    eyebrow: "Enterprise Computing",
    headline: "Precision Hardware,",
    italicWord: "Delivered.",
    subline: "Factory-sealed laptops and workstations for teams across Ghana.",
    image: "/images/hero-laptop.jpg",
    specCaption: "HP EliteBook · ThinkPad X1 · MacBook Air M3",
    primaryCta: { label: "Browse Catalog", href: "/shop" },
    secondaryCta: { label: "Inquire on WhatsApp", topic: "Enterprise Computing & Laptops" },
  },
  {
    id: "printing",
    eyebrow: "Office Infrastructure",
    headline: "Print Smarter,",
    italicWord: "Scale Faster.",
    subline: "High-duty laser fleets, color MFPs, and genuine consumables.",
    image: "/images/hero-office-print.jpg",
    specCaption: "HP LaserJet Pro · Canon imageCLASS · Epson EcoTank",
    primaryCta: { label: "View Printers", href: "/shop?category=printers" },
    secondaryCta: { label: "Inquire on WhatsApp", topic: "Office Printers & Managed Fleets" },
  },
  {
    id: "security",
    eyebrow: "Networks & Surveillance",
    headline: "Built for",
    italicWord: "Continuity.",
    subline: "Managed gigabit switching, IP CCTV systems, and clean backup power.",
    image: "/images/hero-security-network.jpg",
    specCaption: "Cisco Business · Hikvision AcuSense · APC Smart-UPS",
    primaryCta: { label: "Explore Solutions", href: "/shop?category=networking" },
    secondaryCta: { label: "Inquire on WhatsApp", topic: "Networking & CCTV Infrastructure" },
  },
];

export const PARTNER_BRANDS = [
  "HP",
  "Lenovo",
  "Dell",
  "Apple",
  "Canon",
  "Epson",
  "Samsung",
  "LG",
  "Hikvision",
  "Cisco",
  "Logitech",
  "APC",
] as const;

export const CATEGORIES: CategoryItem[] = [
  {
    id: "laptops",
    label: "Laptops & Workstations",
    shortLabel: "Laptops",
    countLabel: "Business & Pro",
    icon: "laptop",
  },
  {
    id: "printers",
    label: "Printers & Inks",
    shortLabel: "Printers",
    countLabel: "Laser & EcoTank",
    icon: "printer",
  },
  {
    id: "monitors",
    label: "Displays & AV",
    shortLabel: "Displays",
    countLabel: "4K IPS & Boardroom",
    icon: "monitor",
  },
  {
    id: "networking",
    label: "Networking",
    shortLabel: "Networking",
    countLabel: "Switches & Wi-Fi",
    icon: "network",
  },
  {
    id: "security",
    label: "CCTV & Security",
    shortLabel: "Security",
    countLabel: "IP & AcuSense",
    icon: "shield",
  },
  {
    id: "power",
    label: "UPS & Power",
    shortLabel: "UPS Power",
    countLabel: "Pure Sine Wave",
    icon: "zap",
  },
  {
    id: "accessories",
    label: "Desk Accessories",
    shortLabel: "Accessories",
    countLabel: "Input & Docks",
    icon: "mouse",
  },
];

export const PRODUCTS: Product[] = [
  {
    id: "hp-elitebook-840-g11",
    slug: "hp-elitebook-840-g11",
    sku: "TT-HP-840G11",
    name: "HP EliteBook 840 G11",
    brand: "HP",
    category: "laptops",
    categoryLabel: "Laptops",
    price: 18400,
    comparePrice: 19800,
    specLine: 'Core Ultra 7 · 16GB DDR5 · 512GB NVMe · 14" WUXGA',
    summary:
      "Machined aluminum 14-inch executive laptop engineered for enterprise security and all-day mobile workloads.",
    image: "/images/hero-laptop.jpg",
    gallery: ["/images/hero-laptop.jpg", "/images/showcase-computing.jpg"],
    badge: "Featured",
    inStock: true,
    warranty: "1-Year Authorized HP Warranty",
    specs: [
      { label: "Processor", value: "Intel Core Ultra 7 155U (12-Core)" },
      { label: "Memory", value: "16GB DDR5-5600 MHz" },
      { label: "Storage", value: "512GB PCIe Gen4 NVMe SSD" },
      { label: "Display", value: '14" WUXGA (1920 × 1200) Anti-Glare IPS' },
      { label: "Connectivity", value: "2× Thunderbolt 4, HDMI 2.1, Wi-Fi 6E" },
      { label: "Operating System", value: "Windows 11 Pro (64-bit)" },
    ],
    highlights: [
      "Wolf Security hardware-enforced endpoint protection",
      "Dual Thunderbolt 4 ports for single-cable docking",
      "5MP IR privacy camera with studio audio",
    ],
  },
  {
    id: "lenovo-thinkpad-x1-carbon-g12",
    slug: "lenovo-thinkpad-x1-carbon-g12",
    sku: "TT-LN-X1CG12",
    name: "ThinkPad X1 Carbon Gen 12",
    brand: "Lenovo",
    category: "laptops",
    categoryLabel: "Laptops",
    price: 24800,
    specLine: 'Core Ultra 7 · 32GB RAM · 1TB SSD · 14" 2.8K OLED',
    summary:
      "Ultralight carbon-fiber flagship ultrabook built to MIL-STD-810H durability with a crisp 2.8K anti-reflective display.",
    image: "/images/showcase-computing.jpg",
    gallery: ["/images/showcase-computing.jpg", "/images/hero-laptop.jpg"],
    badge: "New",
    inStock: true,
    warranty: "1-Year Authorized Lenovo Warranty",
    specs: [
      { label: "Processor", value: "Intel Core Ultra 7 165U vPro" },
      { label: "Memory", value: "32GB LPDDR5x-6400" },
      { label: "Storage", value: "1TB PCIe Gen4 Performance SSD" },
      { label: "Display", value: '14" 2.8K (2880 × 1800) 120Hz OLED' },
      { label: "Weight", value: "1.09 kg Carbon-Weave Chassis" },
      { label: "Operating System", value: "Windows 11 Pro" },
    ],
    highlights: [
      "1.09 kg featherweight executive chassis",
      "Intel vPro enterprise manageability ready",
      "Rapid Charge: 80% battery in 60 minutes",
    ],
  },
  {
    id: "apple-macbook-air-15-m3",
    slug: "apple-macbook-air-15-m3",
    sku: "TT-AP-MBA15M3",
    name: 'MacBook Air 15" M3',
    brand: "Apple",
    category: "laptops",
    categoryLabel: "Laptops",
    price: 21900,
    specLine: 'Apple M3 · 16GB Unified · 512GB SSD · 15.3" Liquid Retina',
    summary:
      "Silent fanless performance paired with an expansive 15.3-inch Liquid Retina display and up to 18 hours battery life.",
    image: "/images/hero-laptop.jpg",
    gallery: ["/images/hero-laptop.jpg", "/images/showcase-computing.jpg"],
    badge: "Popular",
    inStock: true,
    warranty: "1-Year Apple Limited Warranty",
    specs: [
      { label: "Chip", value: "Apple M3 (8-Core CPU, 10-Core GPU)" },
      { label: "Memory", value: "16GB Unified Memory" },
      { label: "Storage", value: "512GB SSD" },
      { label: "Display", value: '15.3" Liquid Retina (2880 × 1864, 500 nits)' },
      { label: "Ports", value: "MagSafe 3, 2× Thunderbolt / USB 4, 3.5mm" },
      { label: "Finish", value: "Midnight / Space Gray" },
    ],
    highlights: [
      "Supports up to two external displays with lid closed",
      "Six-speaker Spatial Audio & 1080p FaceTime HD",
      "Zero-noise aluminum unibody enclosure",
    ],
  },
  {
    id: "hp-laserjet-pro-4103fdw",
    slug: "hp-laserjet-pro-4103fdw",
    sku: "TT-HP-4103FDW",
    name: "HP LaserJet Pro MFP 4103fdw",
    brand: "HP",
    category: "printers",
    categoryLabel: "Printers",
    price: 7850,
    comparePrice: 8400,
    specLine: "40 ppm Mono Laser · Duplex Scan/Print · Dual-Band Wi-Fi",
    summary:
      "High-velocity workgroup multifunction laser printer engineered for demanding offices up to 10 active users.",
    image: "/images/hero-office-print.jpg",
    gallery: ["/images/hero-office-print.jpg", "/images/showcase-printing.jpg"],
    badge: "Featured",
    inStock: true,
    warranty: "1-Year Authorized HP Warranty",
    specs: [
      { label: "Functions", value: "Print, Copy, Scan, Fax" },
      { label: "Print Speed", value: "Up to 40 ppm (A4 Mono)" },
      { label: "Duplex", value: "Automatic 2-Sided Print & Single-Pass Scan" },
      { label: "Connectivity", value: "Gigabit Ethernet, Dual-Band Wi-Fi, USB" },
      { label: "Duty Cycle", value: "Up to 80,000 pages / month" },
      { label: "Toner Series", value: "HP 151A / 151X High-Yield" },
    ],
    highlights: [
      "Single-pass 50-sheet dual-sided document feeder",
      "PIN/pull printing for confidential office documents",
      "Self-healing dual-band Wi-Fi connectivity",
    ],
  },
  {
    id: "canon-imageclass-mf656cdw",
    slug: "canon-imageclass-mf656cdw",
    sku: "TT-CN-MF656",
    name: "Canon imageCLASS MF656Cdw",
    brand: "Canon",
    category: "printers",
    categoryLabel: "Printers",
    price: 8900,
    specLine: '22 ppm Color Laser · 5" Touch Panel · Auto Duplex ADF',
    summary:
      "Crisp color laser multifunction unit delivering boardroom-ready proposals, brochures, and fast duplex scans.",
    image: "/images/showcase-printing.jpg",
    gallery: ["/images/showcase-printing.jpg", "/images/hero-office-print.jpg"],
    badge: "Corporate",
    inStock: true,
    warranty: "1-Year Authorized Canon Warranty",
    specs: [
      { label: "Functions", value: "Color Print, Copy, Scan, Fax" },
      { label: "Print Speed", value: "22 ppm Color & Monochrome" },
      { label: "Interface", value: '5" Intuitive Color Touchscreen' },
      { label: "Paper Capacity", value: "250-Sheet Cassette + 50-Sheet ADF" },
      { label: "Mobile Print", value: "AirPrint, Mopria, Canon PRINT Business" },
      { label: "Cartridges", value: "Canon 067 / 067H CMYK Series" },
    ],
    highlights: [
      "True 1200 × 1200 dpi equivalent color fidelity",
      "One-touch cloud scan to Google Drive & Dropbox",
      "Compact footprint suited for executive suites",
    ],
  },
  {
    id: "lg-ultrafine-27-4k-ips",
    slug: "lg-ultrafine-27-4k-ips",
    sku: "TT-LG-27UP850",
    name: 'LG UltraFine 27" 4K UHD IPS',
    brand: "LG",
    category: "monitors",
    categoryLabel: "Displays",
    price: 6900,
    specLine: "3840 × 2160 IPS · USB-C 96W PD · VESA DisplayHDR 400",
    summary:
      "Borderless 4K studio display delivering single-cable 96W laptop charging and calibrated 95% DCI-P3 color accuracy.",
    image: "/images/prod-monitor.jpg",
    gallery: ["/images/prod-monitor.jpg", "/images/showcase-computing.jpg"],
    badge: "Featured",
    inStock: true,
    warranty: "2-Year Authorized LG Warranty",
    specs: [
      { label: "Panel Size", value: '27" 4K UHD (3840 × 2160) IPS' },
      { label: "Color Gamut", value: "DCI-P3 95% (Hardware Calibrated)" },
      { label: "USB-C Power", value: "96W Power Delivery + DisplayPort Alt" },
      { label: "Inputs", value: "USB-C, DisplayPort 1.4, 2× HDMI" },
      { label: "Ergonomics", value: "Height, Tilt & 90° Pivot Stand" },
      { label: "Audio", value: "Integrated 2× 5W MaxxAudio Speakers" },
    ],
    highlights: [
      "Powers MacBook & EliteBook directly over one USB-C cable",
      "Virtually borderless 3-side architectural frame",
      "Flicker-Safe and Reader Mode for long work sessions",
    ],
  },
  {
    id: "cisco-business-250-24p",
    slug: "cisco-business-250-24p",
    sku: "TT-CS-CBS250",
    name: "Cisco Business 250 24-Port PoE+",
    brand: "Cisco",
    category: "networking",
    categoryLabel: "Networking",
    price: 8200,
    specLine: "24× Gigabit PoE+ (195W) · 4× 1G SFP · Layer 2/3 Smart",
    summary:
      "Enterprise-grade smart managed gigabit switch engineered to power access points, IP phones, and CCTV from one rack unit.",
    image: "/images/hero-security-network.jpg",
    gallery: ["/images/hero-security-network.jpg"],
    badge: "Corporate",
    inStock: true,
    warranty: "Limited Lifetime Cisco Warranty",
    specs: [
      { label: "Ports", value: "24× 10/100/1000 PoE+ + 4× 1G SFP" },
      { label: "PoE Budget", value: "195W Dedicated Power Budget" },
      { label: "Switching Capacity", value: "56 Gbps Non-Blocking" },
      { label: "Management", value: "Cisco Business Dashboard & Web UI" },
      { label: "Routing", value: "Layer 3 Static Routing & VLANs" },
      { label: "Form Factor", value: "1U Rackmount (Kit Included)" },
    ],
    highlights: [
      "Powers IP cameras and Wi-Fi 6 access points directly",
      "Zero-touch deployment with Cisco Business Dashboard",
      "Advanced IEEE 802.1X port security & QoS",
    ],
  },
  {
    id: "hikvision-4mp-acusense-kit",
    slug: "hikvision-4mp-acusense-kit",
    sku: "TT-HK-4MPKIT",
    name: "Hikvision 4MP AcuSense IP Kit",
    brand: "Hikvision",
    category: "security",
    categoryLabel: "Security",
    price: 5950,
    comparePrice: 6500,
    specLine: "4× 4MP IP Cameras · 8-Ch PoE NVR · 2TB Surveillance HDD",
    summary:
      "Complete AI-assisted commercial IP surveillance package with human/vehicle classification and night-vision clarity.",
    image: "/images/hero-security-network.jpg",
    gallery: ["/images/hero-security-network.jpg"],
    badge: "Popular",
    inStock: true,
    warranty: "2-Year Authorized Hikvision Warranty",
    specs: [
      { label: "Cameras", value: "4× 4MP AcuSense Weatherproof IP67 (Dome/Bullet)" },
      { label: "Recorder", value: "8-Channel 4K PoE Network Video Recorder" },
      { label: "Storage", value: "2TB Surveillance-Grade Hard Drive Pre-Installed" },
      { label: "Night Vision", value: "EXIR 2.0 Smart IR up to 30m" },
      { label: "Remote Access", value: "Hik-Connect Mobile & Desktop App" },
      { label: "Expandability", value: "4 Open PoE Channels for Future Growth" },
    ],
    highlights: [
      "AcuSense filters false alarms from rain or shadows",
      "Single-cable PoE setup with crisp 2K/4MP footage",
      "Optional professional site installation across Accra",
    ],
  },
  {
    id: "apc-smart-ups-1500va",
    slug: "apc-smart-ups-1500va",
    sku: "TT-APC-SMT1500",
    name: "APC Smart-UPS 1500VA LCD",
    brand: "APC",
    category: "power",
    categoryLabel: "UPS Power",
    price: 7400,
    specLine: "1500VA / 1000W · Pure Sine Wave · AVR · LCD Status",
    summary:
      "Intelligent network-grade battery backup protecting servers, switches, and workstations from surges and outages.",
    image: "/images/prod-ups.jpg",
    gallery: ["/images/prod-ups.jpg"],
    badge: "Featured",
    inStock: true,
    warranty: "2-Year APC Hardware Warranty",
    specs: [
      { label: "Capacity", value: "1500VA / 1000W Output Power" },
      { label: "Waveform", value: "Pure Sine Wave on Battery" },
      { label: "Regulation", value: "Automatic Voltage Regulation (AVR)" },
      { label: "Outlets", value: "8× IEC 320 C13 Battery & Surge Outlets" },
      { label: "Display", value: "Multifunction Alpha-Numeric LCD Console" },
      { label: "Management", value: "USB, Serial & SmartSlot Expansion" },
    ],
    highlights: [
      "Pure sine wave output safe for active-PFC server PSUs",
      "Automatic Voltage Regulation corrects brownouts without draining battery",
      "Predictive battery replacement date alerts",
    ],
  },
  {
    id: "logitech-executive-desk-kit",
    slug: "logitech-executive-desk-kit",
    sku: "TT-LG-EXECKIT",
    name: "Logitech Executive Desk Bundle",
    brand: "Logitech",
    category: "accessories",
    categoryLabel: "Accessories",
    price: 2150,
    specLine: "MX Master 3S · Brio 1080p Webcam · USB-C 7-in-1 Hub",
    summary:
      "Curated workstation peripheral bundle combining silent precision tracking, Full HD conferencing, and expanded I/O.",
    image: "/images/prod-accessories.jpg",
    gallery: ["/images/prod-accessories.jpg"],
    badge: "New",
    inStock: true,
    warranty: "1-Year Manufacturer Warranty",
    specs: [
      { label: "Mouse", value: "Logitech MX Master 3S (8K DPI, Quiet Clicks)" },
      { label: "Webcam", value: "Full HD 1080p with RightLight & Privacy Shutter" },
      { label: "Docking Hub", value: "Aluminum USB-C (4K HDMI, 100W PD, GbE, 3× USB)" },
      { label: "Compatibility", value: "Windows, macOS, Linux, ChromeOS" },
      { label: "Wireless", value: "Logi Bolt USB Receiver + Bluetooth Low Energy" },
    ],
    highlights: [
      "MagSpeed electromagnetic wheel scrolls 1,000 lines/sec",
      "Multi-device pairing across up to 3 computers",
      "Plug-and-play aluminum USB-C expansion hub",
    ],
  },
  {
    id: "dell-latitude-5550",
    slug: "dell-latitude-5550",
    sku: "TT-DL-LAT5550",
    name: "Dell Latitude 5550 Business",
    brand: "Dell",
    category: "laptops",
    categoryLabel: "Laptops",
    price: 14600,
    specLine: 'Core Ultra 5 · 16GB DDR5 · 512GB NVMe · 15.6" FHD',
    summary:
      "Dependable 15.6-inch fleet laptop featuring a full numeric keypad, expandable dual-DIMM memory, and ExpressCharge.",
    image: "/images/showcase-computing.jpg",
    gallery: ["/images/showcase-computing.jpg", "/images/hero-laptop.jpg"],
    inStock: true,
    warranty: "1-Year Authorized Dell Warranty",
    specs: [
      { label: "Processor", value: "Intel Core Ultra 5 125U (12-Core)" },
      { label: "Memory", value: "16GB DDR5 (Upgradeable to 64GB)" },
      { label: "Storage", value: "512GB M.2 PCIe Gen4 NVMe" },
      { label: "Display", value: '15.6" Full HD (1920 × 1080) IPS Anti-Glare' },
      { label: "Ports", value: "2× Thunderbolt 4, RJ-45 Ethernet, HDMI 2.1" },
      { label: "Keyboard", value: "Backlit Full-Size with Numeric Pad" },
    ],
    highlights: [
      "Built-in RJ-45 Ethernet for direct corporate LAN",
      "Two accessible SODIMM slots for future upgrades",
      "Ideal for finance, operations, and enterprise fleets",
    ],
  },
  {
    id: "epson-ecotank-l6270",
    slug: "epson-ecotank-l6270",
    sku: "TT-EP-L6270",
    name: "Epson EcoTank L6270 Wi-Fi",
    brand: "Epson",
    category: "printers",
    categoryLabel: "Printers",
    price: 5450,
    specLine: "Cartridge-Free Ink Tank · Auto Duplex · 30-Sheet ADF",
    summary:
      "Ultra-low cost-per-page color multifunction printer with PrecisionCore heat-free technology and Ethernet networking.",
    image: "/images/showcase-printing.jpg",
    gallery: ["/images/showcase-printing.jpg", "/images/hero-office-print.jpg"],
    inStock: true,
    warranty: "1-Year Authorized Epson Warranty",
    specs: [
      { label: "Functions", value: "Color Print, Scan, Copy with 30-Sheet ADF" },
      { label: "Yield", value: "Up to 7,500 Black / 6,000 Color Pages Included" },
      { label: "Duplex", value: "Automatic 2-Sided Printing" },
      { label: "Connectivity", value: "Ethernet, Wi-Fi, Wi-Fi Direct, USB" },
      { label: "Printhead", value: "PrecisionCore Heat-Free Technology" },
    ],
    highlights: [
      "Dramatically lower running cost vs. standard cartridges",
      "Spill-free keyed refill bottles",
      "Built-in Ethernet for shared office deployment",
    ],
  },
];

export const SOLUTIONS: SolutionItem[] = [
  {
    number: "01",
    title: "Computing & Workstations",
    caption: "Fleet laptops, desktops, and executive hardware provisioning.",
    category: "laptops",
    topic: "Corporate Computing & Workstations",
  },
  {
    number: "02",
    title: "Networking & Infrastructure",
    caption: "Managed switches, enterprise Wi-Fi, racks, and structured cabling.",
    category: "networking",
    topic: "Enterprise Networking & Infrastructure",
  },
  {
    number: "03",
    title: "CCTV & Smart Security",
    caption: "IP surveillance, NVR storage, and office access control.",
    category: "security",
    topic: "CCTV & Smart Security Systems",
  },
  {
    number: "04",
    title: "Printing & Managed Imaging",
    caption: "High-duty laser fleets, EcoTank units, and original toners.",
    category: "printers",
    topic: "Office Printing & Consumables",
  },
  {
    number: "05",
    title: "Boardroom Displays & AV",
    caption: "4K studio monitors, conference screens, and projection systems.",
    category: "monitors",
    topic: "Boardroom Displays & Audio-Visual",
  },
  {
    number: "06",
    title: "Power & Surge Continuity",
    caption: "Pure sine wave UPS units and enterprise surge protection.",
    category: "power",
    topic: "UPS & Clean Backup Power",
  },
];

export const TRUST_STANDARDS = [
  {
    title: "Genuine Hardware",
    caption: "Factory-sealed inventory backed by official manufacturer warranties.",
  },
  {
    title: "Direct Consultation",
    caption: "Instant WhatsApp sizing, live stock checks, and pro-forma invoices.",
  },
  {
    title: "Accra & Nationwide",
    caption: "Same-day Accra dispatch with tracked delivery across Ghana.",
  },
  {
    title: "Corporate Procurement",
    caption: "Dedicated account pricing for offices, schools, and institutions.",
  },
] as const;

export function formatPrice(amount: number): string {
  return `${SITE_CONFIG.currency} ${amount.toLocaleString("en-US")}`;
}

export function getProductBySlug(slug: string): Product | undefined {
  return PRODUCTS.find((p) => p.slug === slug);
}
