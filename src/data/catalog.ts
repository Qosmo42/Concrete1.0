export type CatalogSection = {
  title: string;
  text?: string;
  items: string[];
  image?: string;
  imageAlt?: string;
};

export type CatalogPage = {
  slug: string;
  label: string;
  kind: "Overview" | "Product" | "Service" | "Maintenance";
  title: string;
  intro: string;
  bullets: string[];
  sections?: CatalogSection[];
  image?: string;
  imageAlt?: string;
  icon: string;
};

export const catalogPages: CatalogPage[] = [
  {
    slug: "products-services",
    label: "Products & Services",
    kind: "Overview",
    title: "Bakery Tray Products and Technical Fabrication",
    intro:
      "Aluminium alloy and stainless steel baking trays, bread and cake moulds, pizza pans, GN pans, trolleys and racks, backed by in house laser cutting, CNC forming, welding, coating, testing and packaging.",
    bullets: [
      "Baking trays, baguette trays, loaf pans and bun pans",
      "Cake, muffin, doughnut and pizza moulds",
      "GN pans, bakery trolleys, sheet pan racks and cooling racks",
      "Laser cutting, CNC punching, bending and hydraulic forming",
      "TIG, MIG, aluminium and gas welding",
      "Nonstick coating, polishing, sandblasting and quality inspection",
    ],
    icon: "grid",
  },
  {
    slug: "sheet-pans",
    label: "Sheet Pans",
    kind: "Product",
    title: "Sheet Pans and Baking Trays",
    intro:
      "Aluminium alloy and stainless steel sheet pans in flat, perforated, nonstick and drying tray formats, made for bakery and food production lines.",
    bullets: [
      "Alu.Alloy sheet pans and perforated sheet pans",
      "Alusteel sheet pans with nonstick finish",
      "Stainless steel drying trays and cooling racks",
      "Alu.Alloy peel boards and food grade silicone baking mats",
      "Custom sizes and thicknesses on request",
    ],
    icon: "grid",
  },
  {
    slug: "baguette-trays",
    label: "Baguette Trays",
    kind: "Product",
    title: "Baguette Trays",
    intro:
      "Multi row baguette trays built for consistent shape, spacing and release across commercial bakery production.",
    bullets: [
      "5, 7, 9, 10 and 24 row baguette trays",
      "Nonstick aluminium alloy finish",
      "Silicone baguette trays",
      "Even heat distribution across every row",
      "Custom row counts and sizes available",
    ],
    icon: "ruler",
  },
  {
    slug: "bread-loaf-pans",
    label: "Bread & Loaf Pans",
    kind: "Product",
    title: "Bread and Loaf Pans",
    intro:
      "Strapped, Pullman, corrugated and cubic loaf pans for bakeries that need repeatable shape and reliable nonstick release.",
    bullets: [
      "Strapped loaf pans in 200g, 600g, 650g and 900g formats",
      "Pullman loaf pans with lids",
      "Corrugated and cubic loaf pans",
      "Plum blossom bread moulds",
      "Nonstick coating options",
    ],
    icon: "layers",
  },
  {
    slug: "bun-pans",
    label: "Bun Pans",
    kind: "Product",
    title: "Hamburger and Hot Dog Bun Pans",
    intro:
      "Multi indent bun pans for high volume burger and hot dog production, formed from aluminium alloy for even baking.",
    bullets: [
      "Hamburger bun pans with 8, 12, 15, 20, 24 and 30 indents",
      "Hot dog bun pans with 12, 14 and 18 indents",
      "Aluminium alloy construction",
      "Even heat distribution and easy release",
      "Custom indent layouts available on request",
    ],
    icon: "grid",
  },
  {
    slug: "cake-muffin-pans",
    label: "Cake & Muffin Pans",
    kind: "Product",
    title: "Cake, Muffin and Doughnut Pans",
    intro:
      "Cake moulds, muffin trays and specialty baking pans for bakeries, cafes and food manufacturing lines.",
    bullets: [
      "Mini cake pans and shell shape cake pans",
      "Muffin trays with 12, 15, 20, 30 and 40 cups",
      "Doughnut baking pans and tart moulds",
      "Round cake moulds and mousse cake rings",
      "Cheese moulds and perforated baking trays",
    ],
    icon: "grid",
  },
  {
    slug: "pizza-pans",
    label: "Pizza Pans",
    kind: "Product",
    title: "Pizza Pans and Pizza Nets",
    intro:
      "Shallow, medium and deep pizza pans plus perforated and anodized formats for crisp crusts and consistent results.",
    bullets: [
      "Shallow, medium and deep pizza pans with hard anodized finish",
      "Rectangular thin crust perforated pizza pans",
      "Pizza pan covers and anodized pizza nets",
      "Nonstick pizza pans",
      "Round and custom sizes",
    ],
    icon: "cog",
  },
  {
    slug: "gn-pans-racks",
    label: "GN Pans & Racks",
    kind: "Product",
    title: "GN Pans, Racks and Kitchen Trays",
    intro:
      "Gastronorm pans, perforated trays and specialty racks for commercial kitchens, catering operations and food production.",
    bullets: [
      "1/1 and 2/3 GN pans with nonstick finish",
      "Perforated sheet pans",
      "Egg pans, baking racks and chicken racks",
      "Stainless steel and aluminium alloy options",
      "Food grade construction for commercial kitchens",
    ],
    icon: "grid",
  },
  {
    slug: "bakery-trolleys",
    label: "Bakery Trolleys",
    kind: "Product",
    title: "Bakery Trolleys and Sheet Pan Racks",
    intro:
      "Platform trolleys, sheet pan racks and enclosed or open bakery trolleys built for daily handling in busy production areas.",
    bullets: [
      "Aluminium platform trolleys",
      "Full size sheet pan racks",
      "Stainless steel sheet pan racks",
      "Enclosed and open type bakery trolleys",
      "Heavy duty wheels and stackable designs",
    ],
    icon: "layers",
  },
  {
    slug: "laser-cutting-cnc",
    label: "Laser Cutting & CNC",
    kind: "Service",
    title: "Laser Cutting and CNC Fabrication",
    intro:
      "German made AMADA fibre laser cutting, CNC punching, bending and hydraulic machines deliver precise blanks and a consistent surface finish on every tray.",
    bullets: [
      "AMADA fibre laser cutting for stainless steel and aluminium alloy",
      "CNC punching and bending to exact specifications",
      "Hydraulic forming and shearing",
      "End to end automation from raw material to dispatch",
      "Small batches and large scale production",
    ],
    icon: "cog",
  },
  {
    slug: "welding",
    label: "Welding Services",
    kind: "Service",
    title: "Welding Services",
    intro:
      "Experienced welders use manual and automated methods to produce strong, durable bakery pans and racks with clean, defect free joints.",
    bullets: [
      "TIG and GTAW welding",
      "MIG and GMAW welding",
      "Aluminium welding and gas welding",
      "Manual and automated welding options",
      "Consistent results to the highest standards",
    ],
    icon: "shield",
  },
  {
    slug: "coating-finishing",
    label: "Coating & Finishing",
    kind: "Service",
    title: "Nonstick Coating and Finishing",
    intro:
      "Surface preparation and certified nonstick coatings for food contact products, tested against recognised safety standards.",
    bullets: [
      "Teflon nonstick coating",
      "Silicone nonstick coating",
      "Premium certified coating option",
      "Polishing, sandblasting and surface preparation",
      "Food contact safety standards checks",
    ],
    icon: "layers",
  },
  {
    slug: "quality-testing",
    label: "Quality Testing",
    kind: "Service",
    title: "Quality Testing and Inspection",
    intro:
      "Dimensional, coating, material, functional and safety testing keep every batch consistent before it leaves the production line.",
    bullets: [
      "Dimensional tolerance and flatness inspection",
      "Surface roughness and coating thickness checks",
      "Abrasion, adhesion and nonstick performance tests",
      "Material composition and hardness analysis",
      "Salt spray, migration, impact, load bearing and heat resistance tests",
    ],
    icon: "shield",
  },
  {
    slug: "mould-sample-making",
    label: "Mould & Sample Making",
    kind: "Service",
    title: "Mould and Sample Development",
    intro:
      "From first drawing to approved sample, our team supports product development and prepares for repeatable mass production.",
    bullets: [
      "Drawing and production assessment",
      "Mould designing and development",
      "Sample making and confirmation",
      "Support from request to final drawing",
      "Mass production after sample approval",
    ],
    icon: "ruler",
  },
  {
    slug: "packaging-delivery",
    label: "Packaging & Delivery",
    kind: "Service",
    title: "Packaging and Delivery",
    intro:
      "Custom packaging protects each product and carries your brand from inspection through to dispatch and delivery.",
    bullets: [
      "Custom material selection and design",
      "High precision printing",
      "Eco friendly packaging materials",
      "Inspection before dispatch",
      "Delivery coordination to your site",
    ],
    icon: "layers",
  },
  {
    slug: "pipe-lines-installation-testing",
    label: "Pipe lines Installation & Testing",
    kind: "Service",
    title: "Pipe Lines Installation and Testing",
    intro:
      "Supply, installation, pressure testing and commissioning of pipe lines for residential, commercial and food production facilities across Dubai and the UAE.",
    bullets: [
      "MS pipes",
      "GI pipes",
      "PVC pipes",
      "Stainless steel pipes (Grade 304,316)",
    ],
    icon: "droplet",
  },
  {
    slug: "chimney-cleaning",
    label: "Chimney Cleaning",
    kind: "Maintenance",
    title: "Chimney Cleaning",
    intro:
      "Clean, safe and efficient chimney cleaning for commercial kitchens and food production facilities. We remove grease, oil and carbon build up so your exhaust system performs safely and efficiently.",
    bullets: [],
    sections: [
      {
        title: "You are not getting the results you want",
        text:
          "Time, temperature, ingredients and equipment can all be correct and still the result you are aiming for stays out of reach. When every visible factor is already in place, the cause is often hiding inside the chimney.",
        items: [
          "Time is checked and controlled",
          "Temperature is set correctly",
          "Ingredients are measured and consistent",
          "Materials are in good condition",
          "Items are placed properly",
          "The best result is still difficult to achieve",
        ],
        image: "/assets/chimney/chimney-results.webp",
        imageAlt: "Bakery production conditions that affect the final result",
      },
      {
        title: "Maybe it is time for a different approach",
        text:
          "The real cause might be hiding in your chimney. A dirty or blocked chimney silently reduces efficiency, affects performance, increases fuel consumption and leads to costly production interruptions.",
        items: [
          "A dirty or blocked chimney reduces efficiency without warning",
          "Performance drops and fuel consumption rises",
          "Ignoring maintenance can lead to wall cracks and structural damage",
          "Built up grease and carbon increase the risk of chimney fires",
          "Blocked flues can create carbon monoxide hazards",
          "Production shutdowns and costly repairs follow",
        ],
        image: "/assets/chimney/chimney-cause.webp",
        imageAlt: "Commercial kitchen chimney and exhaust system",
      },
      {
        title: "How we do it",
        text:
          "Every job is planned around safety, hygiene and the condition of your system. The result is a clean chimney, a safe kitchen and better performance after every visit.",
        items: [
          "Proper equipment, tools and skilled manpower to execute the work professionally",
          "Hygiene and safety first with strict food safety protocols on site",
          "Specialised bristle tools that clean the chimney without causing damage",
          "Dry cleaning method with no chemicals used during the process",
          "Quality assurance with every component reassembled correctly and securely",
        ],
        image: "/assets/chimney/chimney-process.webp",
        imageAlt: "Professional chimney cleaning equipment and process",
      },
    ],
    icon: "wind",
  },
  {
    slug: "kitchen-hood-annual-maintenance",
    label: "Kitchen Hood Annual Maintenance",
    kind: "Maintenance",
    title: "Kitchen Hood Annual Maintenance",
    intro:
      "A structured annual maintenance checklist for kitchen exhaust hoods, grease filters, exhaust ducts and exhaust fans. Scheduled inspection and deep cleaning keep the system safe, efficient and compliant.",
    bullets: [],
    image: "/assets/kitchen-hood-maintenance.webp",
    imageAlt: "Kitchen exhaust hood and duct during annual maintenance",
    sections: [
      {
        title: "Exhaust hood",
        items: [
          "Clean internal and external hood surfaces",
          "Remove grease and oil deposits",
          "Inspect hood structure and joints",
          "Check grease collection trays and drain points",
        ],
      },
      {
        title: "Grease filters",
        items: [
          "Remove and deep clean filters",
          "Inspect for damage, corrosion or blockage",
          "Replace damaged filters",
        ],
      },
      {
        title: "Exhaust duct",
        items: [
          "Inspect ductwork for grease accumulation",
          "Clean internal duct surfaces",
          "Check access doors and duct connections",
          "Inspect for leakage and corrosion",
        ],
      },
      {
        title: "Exhaust fan",
        items: [
          "Clean fan blades and housing",
          "Check motor and bearings",
          "Inspect belts, pulleys and vibration",
        ],
      },
    ],
    icon: "cog",
  },
];
