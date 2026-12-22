import { catalogPages } from "./catalog";

const catalogHref = (slug: string) => `/catalog/${slug}`;

export const site = {
  title: "HULM ALMUGHTARIB TECHNICAL SERVICES CO | Technical Services in Dubai & UAE",
  phoneLabel: "+971 52 912 0231",
  phoneHref: "tel:+971529120231",
  address: "Sulthan building, Office no G03, Naif, Deira, Dubai UAE, PO Box 84905",
  email: "sales@hamtechserv.com",
  bookingUrl: "/contact",
  twitterUrl: "https://x.com/hulmalmughtarib?s=11",
  mapUrl:
    "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent(
      "HULM ALMUGHTARIB TECHNICAL SERVICES CO, Sulthan building, Office no G03, Naif, Deira, Dubai, UAE, PO Box 84905",
    ),
};

export const footerContact = {
  company: "HULM ALMUGHTARIB TECHNICAL SERVICES CO",
  addressLines: ["Sulthan building", "Office no G03", "Naif, Deira", "PO Box 84905, Dubai UAE"],
  email: "sales@hamtechserv.com",
  phones: [{ label: "+971 52 912 0231", href: "tel:+971529120231" }],
  designCredit: {
    label: "Ctrl Plus Tech",
    href: "https://www.ctrlplustech.com/",
  },
};

export const whatsapp = {
  label: "+971 55 156 1520",
  href: "https://wa.me/971551561520",
};

export const assets = {
  hero: "/assets/hero-google-reference.jpg",
  heroOg: "/assets/home-maintenance.webp",
  sitePhoto: "/assets/whatsapp-site-photo.webp",
  hulmMark: "/assets/hulm-logo-mark.png",
  whatsapp: "/assets/whatsapp-icon.png",
};

export type NavLink = {
  label: string;
  href: string;
  icon?: string;
  description?: string;
};

export type NavGroup = {
  title: string;
  links: NavLink[];
};

export type NavEntry = {
  label: string;
  href: string;
  groups?: NavGroup[];
  children?: NavLink[];
};

const productMenuLinks = catalogPages
  .filter((page) => page.kind === "Product")
  .map((page) => ({ label: page.label, href: catalogHref(page.slug), icon: page.icon }));

const manufacturingMenuLinks = catalogPages
  .filter((page) => page.kind === "Service")
  .map((page) => ({ label: page.label, href: catalogHref(page.slug), icon: page.icon }));

const maintenanceMenuLinks = catalogPages
  .filter((page) => page.kind === "Maintenance")
  .map((page) => ({ label: page.label, href: catalogHref(page.slug), icon: page.icon }));

export const navItems: NavEntry[] = [
  { label: "HOME", href: "/" },
  {
    label: "PRODUCTS",
    href: "/products",
    groups: [
      { title: "Bakery Products", links: productMenuLinks },
      { title: "Manufacturing Services", links: manufacturingMenuLinks },
      { title: "Annual Maintenance Checklist", links: maintenanceMenuLinks },
    ],
  },
  { label: "ABOUT", href: "/about" },
  { label: "CONTACT", href: "/contact" },
];

export const hero = {
  kicker: "LICENSED TECHNICAL SERVICES IN DUBAI AND UAE",
  title: "Technical services that keep your property running",
  text: "Licensed technicians for AC, electrical, plumbing, carpentry, painting, tiling and complete property maintenance. Same day response across Dubai and the UAE, with one team from inspection to handover.",
  stats: [
    { value: "15+", label: "Years in the UAE" },
    { value: "10+", label: "Licensed activities" },
    { value: "24/7", label: "Emergency response" },
  ],
};

export const introNavy = {
  title: "A Leading Technical Services Company in Dubai",
  paragraphs: [
    "HULM ALMUGHTARIB TECHNICAL SERVICES CO has earned its reputation as one of the most trusted technical services companies in Dubai. Our team of skilled engineers and certified technicians delivers every service on time, within budget, and to the highest standard. Whether you need a fast emergency repair or a long term building maintenance contract, we are ready to help. No hidden charges. No substandard work. Just a reliable technical service company you can trust for all types of maintenance work.",
  ],
};

export const managingDirector = {
  kicker: "Our Leadership",
  name: "Pradeep Rajasekar",
  title: "Managing Director",
  credentials:
    "Bachelor's Degree in Engineering, Chennai | Master of Business Administration (MBA), Victoria University, Australia",
  image: "/assets/pradeep-rajasekar.webp",
  alt: "Pradeep Rajasekar, Managing Director of HULM ALMUGHTARIB TECHNICAL SERVICES",
  paragraphs: [
    "Mr. Pradeep Rajasekar serves as the Managing Director of HULM ALMUGHTARIB TECHNICAL SERVICES. With a strong educational background in engineering and business administration, he brings together technical knowledge, strategic business insight, and leadership capabilities to drive the company's operations and growth.",
    "Holding a Bachelor's degree in Engineering from Chennai and an MBA from Victoria University, Australia, Mr. Pradeep combines technical expertise with a comprehensive understanding of business management. His leadership focuses on strategic planning, operational excellence, business development, and maintaining high standards of service delivery.",
    "As Managing Director, he plays a key role in overseeing the company's overall operations, guiding business strategies, strengthening client relationships, and identifying opportunities for sustainable growth. Through his commitment to quality, professionalism, and continuous improvement, he aims to ensure that HULM ALMUGHTARIB TECHNICAL SERVICES continues to deliver reliable solutions and build lasting relationships with its clients.",
    "His vision and leadership reflect the company's commitment to excellence, integrity, and long-term success.",
  ],
};

export const introLight = {
  title: "Professional Home Maintenance Services in Dubai",
  paragraphs: [
    "Keeping your property in perfect condition requires more than occasional repairs. It demands a reliable partner you can count on year round. As a full service building maintenance company in Dubai, HULM ALMUGHTARIB TECHNICAL SERVICES CO delivers comprehensive home maintenance solutions designed to protect your property, prevent costly breakdowns, and keep every system running at its peak performance. From routine inspections and minor fixes to emergency callouts and scheduled maintenance contracts, our experienced team handles it all under one roof. We understand the demands Dubai’s climate places on residential and commercial properties: the heat, the humidity, and the constant wear that make professional technical services in Dubai not just a convenience, but an essential investment. Our home maintenance services in Dubai cover every aspect of your property, including electrical and plumbing repairs, AC servicing, painting, carpentry, tiling, waterproofing, and general handyman work. Whether you own a villa, apartment, or commercial space, we provide flexible maintenance packages, monthly, quarterly, or yearly, tailored to your property size, maintenance needs and budget.",
  ],
};

export type Service = {
  title: string;
  text: string;
  cta: string;
  href: string;
  image: string;
  alt: string;
};

export const services: Service[] = [
  {
    title: "Wallpaper Fixing Works",
    text: "Professional wallpaper installation and interior wall finishing",
    cta: "Wallpaper Services",
    href: "/contact",
    image: "/assets/service-wallpaper-fixing.webp",
    alt: "Finished interior wall with wallpaper fixing work",
  },
  {
    title: "Electromechanical Equipment Installation and Maintenance",
    text: "Safe and reliable electrical installations and maintenance",
    cta: "Electromechanical Services",
    href: "/contact",
    image: "/assets/service-electromechanical.webp",
    alt: "Technician working on electromechanical equipment installation",
  },
  {
    title: "False Ceiling and Light Partitions Installation",
    text: "Ceiling installation, partitioning and interior space solutions",
    cta: "Ceiling and Partition Services",
    href: "/contact",
    image: "/assets/service-ceiling.webp",
    alt: "Interior ceiling installation work in progress",
  },
  {
    title: "Air Conditioning, Ventilation and Air Filtration",
    text: "Efficient air distribution systems for temperature control and air quality",
    cta: "AC and Ventilation Services",
    href: "/contact",
    image: "/assets/service-ac.webp",
    alt: "Air conditioning unit being serviced by a technician",
  },
  {
    title: "Carpentry and Wood Flooring Works",
    text: "Carpentry solutions, wood flooring installation and finishing works",
    cta: "Carpentry and Flooring",
    href: "/contact",
    image: "/assets/service-carpentry-wood.webp",
    alt: "Carpentry and wood flooring installation work",
  },
  {
    title: "Plumbing and Sanitary Installation",
    text: "Plumbing installations, sanitary fittings and maintenance services",
    cta: "Plumbing Services",
    href: "/contact",
    image: "/assets/service-plumbing.webp",
    alt: "Plumber repairing water pipes inside a wall",
  },
  {
    title: "Floor and Wall Tiling Works",
    text: "Tile installation, durable replacement and finishing works",
    cta: "Tiling Services",
    href: "/contact",
    image: "/assets/service-tiles.webp",
    alt: "Technician fitting a ceramic wall tile",
  },
  {
    title: "Building Cleaning Services",
    text: "Professional cleaning and building upkeep services",
    cta: "Building Cleaning",
    href: "/contact",
    image: "/assets/home-maintenance.webp",
    alt: "Technician carrying out building maintenance",
  },
  {
    title: "Painting Contracting",
    text: "Interior and exterior painting and surface finishing",
    cta: "Painting Services",
    href: "/contact",
    image: "/assets/service-painting.webp",
    alt: "Painter applying paint to a wall with a roller",
  },
  {
    title: "Plaster Works",
    text: "Wall plastering, surface preparation and finishing solutions",
    cta: "Plaster Services",
    href: "/contact",
    image: "/assets/service-ceiling.webp",
    alt: "Interior wall and ceiling finishing work",
  },
];

export const handyman = {
  title: "Handyman Services in Dubai: One Call for Every Small Job",
  paragraphs: [
    "Not every job needs a specialist crew. A dripping tap, a loose cabinet hinge, a dead socket, a TV waiting to be mounted: these are the jobs that pile up on the to do list. HULM ALMUGHTARIB TECHNICAL SERVICES CO sends a skilled handyman in Dubai to clear that list in one visit, so you’re not booking three companies for three small fixes.",
    "Our handymen come from the same trades we work in every day: plumbing, electrical, AC, carpentry and tiling. The person who hangs your shelves can also reseal a leaking shower tray or swap a faulty light fitting.",
  ],
  listTitle: "Common handyman jobs we handle:",
  jobs: [
    "Furniture assembly and TV, shelf and curtain rod mounting",
    "Tap, mixer and toilet flush repairs",
    "Light fittings, switches and socket replacements",
    "Door, lock, hinge and cabinet adjustments",
    "Silicone resealing, grout touch ups and small tile replacements",
    "Wall patching and minor paint touch ups",
    "AC filter cleaning and thermostat checks",
  ],
  closing:
    "We cover villas, apartments and offices across Dubai, Sharjah, Ajman, Ras Al Khaimah and Umm Al Quwain from our base in Naif, Deira. Calls are answered 24/7, and a handyman can usually reach you within 45 minutes. If a small fix turns out to be a bigger job, the same team takes it on. There’s no hand off to another company.",
};

export const comprehensive = {
  title: "Comprehensive Technical Services Across Dubai",
  paragraphs: [
    "HULM ALMUGHTARIB TECHNICAL SERVICES CO delivers reliable, expert solutions for residential and commercial clients across Dubai, Ajman, Sharjah, and Umm Al Quwain. Whether you need AC and ventilation work, electromechanical installation, plumbing, carpentry, false ceiling installation, painting, plaster or a complete renovation, our certified technicians are equipped to handle every job. On time and to the highest standard.",
    "As a full service technical services company Dubai clients trust, we cover everything your property needs under one roof. From routine maintenance and emergency repairs to large scale fit out projects, our teams bring professional expertise and quality craftsmanship to every assignment. Our teams are available 24 hours a day across all major Dubai locations. Homeowners, landlords, and businesses across Dubai and Sharjah choose us because we deliver on every promise. Skilled teams, transparent pricing, and lasting results. When searching for a technical service company in Dubai that combines speed, quality, and accountability, HULM ALMUGHTARIB TECHNICAL SERVICES CO is the name that comes up. Every time.",
  ],
  quickLinks: [
    { label: "Wallpaper Fixing", href: "/services", icon: "layers" },
    { label: "Electromechanical", href: "/services", icon: "bolt" },
    { label: "False Ceiling", href: "/services", icon: "ruler" },
    { label: "AC and Ventilation", href: "/services", icon: "wind" },
    { label: "Carpentry and Flooring", href: "/services", icon: "saw" },
    { label: "Plumbing and Sanitary", href: "/services", icon: "droplet" },
    { label: "Tiling Works", href: "/services", icon: "grid" },
    { label: "Building Cleaning", href: "/services", icon: "shield" },
    { label: "Painting Contracting", href: "/services", icon: "hammer" },
    { label: "Plaster Works", href: "/services", icon: "cog" },
  ],
};

export const about = {
  whoTitle: "WHO WE ARE",
  whoParagraphs: [
    "HULM ALMUGHTARIB TECHNICAL SERVICES CO is committed to enhancing operational efficiency, ensuring hygiene and safety standards and delivering lasting value through skilled expertise and dependable service.",
    "We are a service oriented company in the Gulf region with well experienced service engineers and skilled technicians with more than 15 years of experience in the UAE market. We bring together multiple technical disciplines under one service provider.",
    "With more than 10 licensed business activities, we offer integrated solutions designed to simplify project coordination, improve service efficiency and provide clients with a dependable partner for their facility requirements. From individual maintenance requirements to complete installation and improvement works, our focus remains on quality workmanship, timely execution and lasting customer satisfaction.",
    "Our services cover every stage of a project, from understanding client requirements and developing technical concepts to fabrication, installation and final handover. We combine technical knowledge, practical expertise and professional execution to deliver solutions that meet our clients operational requirements, project expectations and budget.",
  ],
  philosophyLead: "Our philosophy is simple",
  philosophy: "Your property. Our Expertise. Your Peace of mind.",
  visionTitle: "OUR VISION",
  visionParagraphs: [
    "To become a trusted service provider in bakery manufacturing and commercial bakery fabrication by delivering innovation, reliable and high quality solutions in fabrication, air systems and facility maintenance that support our clients business growth.",
  ],
  missionTitle: "OUR MISSION",
  missionParagraphs: [
    "To provide high quality, reliable and compliant technical services, including fabrication works, AC ducting, air filtration, electrical systems, plumbing and wall finishing, tailored to the needs of bakeries and food production facilities, and to complete projects within agreed timelines and specifications.",
  ],
  story: { label: "OUR PROCESS", href: "/process" },
};

export const aboutPage = {
  kicker: "ABOUT US",
  title: "A trusted technical services partner in the UAE",
  text: "HULM ALMUGHTARIB TECHNICAL SERVICES CO brings experienced engineers, skilled technicians and more than 10 licensed business activities together under one service provider.",
  stats: [
    { value: "15+", label: "Years of UAE market experience" },
    { value: "10+", label: "Licensed business activities" },
    { value: "24/7", label: "Technical support and response" },
    { value: "08", label: "Step project process" },
  ],
  contactTitle: "Contact us today to discuss your project requirements.",
  contactText: "Share your site details, scope and timeline. Our team will review the requirements and recommend the right technical solution.",
};

export const aboutGallery = [
  {
    title: "Electrical control panel servicing",
    image: "/assets/about/technician-control-panel.webp",
  },
  {
    title: "Powder coated steel fabrication",
    image: "/assets/about/powder-coated-steel-fabrication.webp",
  },
  {
    title: "Aluminum tray",
    image: "/assets/about/aluminum-tray.webp",
  },
  {
    title: "Stainless steel table",
    image: "/assets/about/ss-table.webp",
  },
  {
    title: "Aluminium cladding",
    image: "/assets/about/aluminium-cladding.webp",
  },
];

export const advantages = [
  {
    title: "Customized Solutions",
    text: "Every project is developed according to specific client requirements.",
    icon: "tag",
  },
  {
    title: "Quality Fabrication",
    text: "We focus on durability, precision, professional finishing and committed hygiene and safety standards.",
    icon: "layers",
  },
  {
    title: "Practical Engineering",
    text: "A skilled and experienced technical team finds solutions designed for functionality, efficiency and ease of maintenance.",
    icon: "cog",
  },
  {
    title: "Project Coordination",
    text: "We support the project from initial planning through installation and handover.",
    icon: "users",
  },
  {
    title: "Reliable Execution",
    text: "We are committed to agreed project specifications and schedules.",
    icon: "clock",
  },
  {
    title: "Customer Satisfaction",
    text: "Our priority is to deliver solutions that meet operational expectations.",
    icon: "award",
  },
];

export const process = {
  kicker: "OUR PROCESS",
  title: "From Requirements to Completion",
  text: "From inspection and planning to execution, cleaning, maintenance and completion, we deliver solutions that keep your facility operating at its best.",
  steps: [
    {
      title: "Understanding your requirements",
      text: "We begin by understanding your facility, operational needs, technical requirements and project objectives.",
    },
    {
      title: "Site inspection and assessment",
      text: "We conduct a thorough site inspection to evaluate existing installations, identify concerns and determine the required scope of work.",
    },
    {
      title: "Planning and technical proposal",
      text: "We develop a practical solution with technical recommendations, method statements, project timelines and detailed quotations.",
    },
    {
      title: "Approval and coordination",
      text: "We coordinate with management and relevant departments to secure approvals, arrange access and plan work schedules.",
    },
    {
      title: "Execution and implementation",
      text: "Qualified personnel, suitable equipment and proper safety procedures carry out the approved works while minimizing disruption.",
    },
    {
      title: "Testing and quality inspection",
      text: "We perform inspection, operational testing and quality checks to ensure the completed work meets the agreed requirements.",
    },
    {
      title: "Handover and completion",
      text: "We submit completion reports, testing records, relevant documentation and recommendations for future requirements.",
    },
    {
      title: "After sales support",
      text: "We provide 24/7 technical support, preventive maintenance and responsive assistance, with AMC packages at reasonable prices.",
    },
  ],
};

export const clients = [
  { name: "IFFCO", logo: "/assets/clients/iffco.png" },
  { name: "Wonder Baker", logo: "/assets/clients/wonder-baker.png" },
  { name: "Al Kabeer", logo: "/assets/clients/al-kabeer.png" },
  { name: "Falconpack", logo: "/assets/clients/falconpack.png" },
  { name: "Ghassan Aboud Group", logo: "/assets/clients/ghassan-aboud-group.png" },
  { name: "Al Shalal", logo: "/assets/clients/al-shalal.png" },
  { name: "Greenland", logo: "/assets/clients/greenland.png" },
  { name: "Tanweer", logo: "/assets/clients/tanweer.png" },
  { name: "Noon", logo: "/assets/clients/noon.png" },
  { name: "ABC", logo: "/assets/clients/abc.png" },
];

export const testimonial = {
  kicker: "WHAT OUR CUSTOMER SAY ABOUT US",
  quote:
    "“I have been using HULM ALMUGHTARIB TECHNICAL SERVICES CO for all my villa’s maintenance needs in Dubai. Their team is incredibly professional and responsive. From emergency AC repair to full electrical wiring and plumbing installations, they have exceeded expectations every time. As a property manager, I need a reliable technical services company that offers 24/7 support, and they deliver every time.”",
  name: "Ahmed K, Property Manager",
};

export const customerStories = [
  {
    service: "Villa maintenance",
    location: "Dubai Marina",
    quote:
      "Our villa had repeated AC and electrical issues. The team took over the full maintenance schedule and now reaches us the same day, even on weekends.",
    name: "Ahmed K.",
    role: "Property Manager",
    tags: ["AC and ventilation", "Electrical", "Plumbing"],
  },
  {
    service: "Bakery fabrication",
    location: "Al Quoz",
    quote:
      "They fabricated our bakery trays and completed the installation on schedule. The finish and fit matched the specification and the team kept us updated at every stage.",
    name: "Rashid M.",
    role: "Operations Manager",
    tags: ["Bakery trays", "Laser cutting", "Welding"],
  },
  {
    service: "Office fit out",
    location: "Business Bay",
    quote:
      "The crew worked around our office hours and kept the site clean. Painting, plaster and building cleaning were completed without disruption to our staff.",
    name: "Priya S.",
    role: "Facility Manager",
    tags: ["Painting", "Plaster", "Building cleaning"],
  },
];

export const coverage = {
  eyebrow: "COVERAGE",
  title: "AREAS WE COVER",
  text: "As a technical services company in Dubai with teams stationed across the city, we provide fast response times in every major area:",
  groups: [
    {
      title: "Dubai",
      items: [
        "Al Quoz",
        "Al Barsha",
        "Business Bay",
        "Downtown Dubai",
        "DIFC",
        "Dubai Marina",
        "JBR",
        "JLT",
        "Palm Jumeirah",
        "Jumeirah",
        "JVC",
        "Discovery Gardens",
        "Mirdif",
        "Al Nahda",
        "Dubai Silicon Oasis",
      ],
    },
    {
      title: "Other Emirates",
      items: ["Sharjah", "Ajman", "Umm Al Quwain"],
    },
  ],
};

export const faqs = [
  {
    q: "What technical services does HULM ALMUGHTARIB TECHNICAL SERVICES CO offer in Dubai?",
    a: "We offer a comprehensive range of technical services in Dubai including wallpaper fixing, electromechanical installation, false ceilings, AC and ventilation, carpentry and wood flooring, plumbing, tiling, building cleaning, painting and plaster works for residential and commercial clients across the UAE.",
  },
  {
    q: "Is HULM ALMUGHTARIB TECHNICAL SERVICES CO a licensed company in Dubai?",
    a: "Yes. We are a registered and licensed technical services company in Dubai. All our technicians are certified professionals and our services comply fully with UAE building and safety standards.",
  },
  {
    q: "Do you offer building maintenance contracts for companies in Dubai?",
    a: "Yes. We provide tailored Annual Maintenance Contracts (AMC) for businesses, property management companies, and building owners across Dubai. Our building maintenance packages cover scheduled inspections, preventive maintenance, and priority emergency response, keeping your property in perfect condition at a fixed, predictable cost.",
  },
  {
    q: "How does HULM ALMUGHTARIB TECHNICAL SERVICES CO compare to other maintenance companies in Dubai?",
    a: "We combine wide service coverage, certified technicians, transparent pricing, and 24/7 availability, making us a preferred choice over other maintenance companies in Dubai.",
  },
  {
    q: "Do you provide building cleaning and plaster works in Dubai?",
    a: "Yes. Our team provides professional building cleaning, wall plastering, surface preparation and finishing services for residential, commercial and food production facilities across Dubai and the UAE.",
  },
  {
    q: "How do I book your technical services in Dubai?",
    a: "Booking is simple. Call us at +971 52 912 0231, WhatsApp us directly, or email sales@hamtechserv.com. We confirm your appointment quickly and dispatch a certified technician at your preferred time, same day in most cases.",
  },
];

export const quickLinks = [
  { label: "About Us", href: "/about" },
  { label: "Products & Services", href: "/products" },
  { label: "Customer Stories", href: "/stories" },
  { label: "Contact Us", href: "/contact" },
];

export const footerBakery = catalogPages
  .filter((page) => page.kind === "Product")
  .map((page) => ({ label: page.label, href: catalogHref(page.slug) }));

export const footerManufacturing = catalogPages
  .filter((page) => page.kind === "Service")
  .map((page) => ({ label: page.label, href: catalogHref(page.slug) }));

export const footerMaintenance = catalogPages
  .filter((page) => page.kind === "Maintenance")
  .map((page) => ({ label: page.label, href: catalogHref(page.slug) }));


