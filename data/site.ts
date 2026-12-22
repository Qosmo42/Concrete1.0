export const site = {
  name: "Lakshmi Kurti Collection",
  shortName: "Lakshmi",
  tagline: "Elegance In Every Thread",
  description:
    "Pure cotton kurtis from Lakshmi Kurti Collection, Surat. Timeless silhouettes, hand-finished details and everyday ease.",
  instagram: "https://www.instagram.com/lakshmi_kurti_collection_/",
  instagramHandle: "@lakshmi_kurti_collection_",
  whatsapp: "", // add a number in international format, digits only, e.g. "919876543210"
  showroom: {
    lines: [
      "Shop No 2, Lakshmi Collection",
      "Rajhans Aron, Panch Pandav Ln",
      "Opposite Surat Civil Court, Meghdoot Society",
      "Athwalines, Athwa, Surat, Gujarat 395007",
    ],
    hours: "Mon – Sat · 10:00 – 20:00",
  },
  policies: {
    returns: "7-day return & exchange on unworn pieces with tags intact.",
    shipping: "Dispatch within 48 hours. Free shipping across India on orders above ₹999.",
  },
} as const;

export const showroomMapUrl =
  "https://www.google.com/maps/search/?api=1&query=" +
  encodeURIComponent(
    "Shop No 2, Lakshmi Collection, Rajhans Aron, Panch Pandav Ln, opposite Surat Civil Court, Meghdoot Society, Athwalines, Athwa, Surat, Gujarat 395007"
  );

export const nav = [
  { label: "Shop", href: "/shop/" },
  { label: "Our Story", href: "/our-story/" },
  { label: "Visit", href: "/#visit" },
] as const;
