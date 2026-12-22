// =====================================================================
// PORTFOLIO – all entries are real site photographs supplied by the owner (sample: false).
// An entry with sample omitted/true would be a FICTIONAL demonstration entry: it gets a
// "Sample Project" badge and demo notices (see hasSampleProjects). Do not add budgets, client names,
// dates, dimensions or measurable results unless confirmed by the client.
// =====================================================================
import { images } from "./images";

export const categories = [
  "All Projects",
  "Structural Engineering and Reinforced Concrete Construction",
  "Civil Engineering, Site Supervision and Construction Management",
  "Water Supply Engineering and Pipeline Infrastructure",
  "Metal Fabrication, Architectural and Building Improvement Works",
  "Concrete Technology and Construction Quality Control",
] as const;

export type Project = {
  slug: string;
  n: number;
  title: string;
  category: string;
  location: string;
  description: string;
  cover: string;
  overview: string;
  scope: string[];
  activities: string[];
  gallery: string[];
  info: { label: string; value: string }[];
  related: string[];
  /** false = real site photograph (no "sample" labelling). Omitted/true = fictional demo entry. */
  sample?: boolean;
  /** true = the photo is taller than wide; the detail page then shows it at its natural portrait ratio. */
  portrait?: boolean;
  /** CSS object-position used when the cover is cropped on cards (e.g. "center 65%"). */
  focus?: string;
  /** CSS aspect-ratio of the portrait photo on the detail page (e.g. "539 / 719"); defaults to "501 / 890". */
  photoAspect?: string;
};

export const projects: Project[] = [
  {
    slug: "reinforced-concrete-construction",
    n: 1,
    title: "Reinforced Concrete Construction",
    category: "Structural Engineering and Reinforced Concrete Construction",
    location: "Sri Lanka",
    sample: false,
    description:
      "This showcases the preparation of a reinforced concrete structure, featuring strategically positioned steel reinforcement bars and timber formwork. The temporary supports and carefully arranged formwork create the required structural shape, including a rectangular opening. These preparations are essential for maintaining the correct dimensions, alignment and structural strength before concrete is poured.",
    cover: images.reinforcedConcrete,
    overview:
      "This showcases the preparation of a reinforced concrete structure, featuring strategically positioned steel reinforcement bars and timber formwork. The temporary supports and carefully arranged formwork create the required structural shape, including a rectangular opening. These preparations are essential for maintaining the correct dimensions, alignment and structural strength before concrete is poured.",
    scope: ["Reinforced concrete construction", "Steel reinforcement placement", "Timber formwork and temporary supports"],
    activities: [
      "Positioning of steel reinforcement bars",
      "Setting up timber formwork and temporary supports",
      "Forming the required structural shape, including the rectangular opening",
      "Maintaining correct dimensions and alignment before concrete is poured",
    ],
    gallery: [images.reinforcedConcrete],
    info: [
      { label: "Service Area", value: "Building and Industrial Construction" },
      { label: "Project Type", value: "Reinforced concrete structure" },
      { label: "Status", value: "Site photograph" },
    ],
    related: ["concrete-slump-test-and-workability-assessment", "roadside-engineering-inspection-and-site-supervision", "building-construction-and-site-equipment"],
  },
  {
    slug: "concrete-slump-test-and-workability-assessment",
    n: 2,
    title: "Concrete Slump Test and Workability Assessment",
    category: "Concrete Technology and Construction Quality Control",
    location: "Sri Lanka",
    sample: false,
    portrait: true,
    photoAspect: "638 / 850",
    focus: "center 45%",
    description:
      "This project showcases equipment used for conducting a concrete slump test, a common on-site quality control procedure. The metal slump cone is filled with fresh concrete and carefully lifted to observe how much the concrete settles. This test helps engineers assess the workability and consistency of fresh concrete before placement, ensuring that the mix is suitable for the intended construction activity.",
    cover: images.slumpTest,
    overview:
      "This project showcases equipment used for conducting a concrete slump test, a common on-site quality control procedure. The metal slump cone is filled with fresh concrete and carefully lifted to observe how much the concrete settles. This test helps engineers assess the workability and consistency of fresh concrete before placement, ensuring that the mix is suitable for the intended construction activity.",
    scope: [
      "Concrete slump test",
      "Workability and consistency of fresh concrete",
      "On-site quality control",
    ],
    activities: [
      "Filling the metal slump cone with fresh concrete",
      "Carefully lifting the cone to observe how much the concrete settles",
      "Assessing workability and consistency before placement",
      "Confirming the mix is suitable for the intended construction activity",
    ],
    gallery: [images.slumpTest],
    info: [
      { label: "Service Area", value: "Engineering Consultancy" },
      { label: "Project Type", value: "Concrete quality control" },
      { label: "Status", value: "Site photograph" },
    ],
    related: ["reinforced-concrete-construction", "courtyard-paving-and-landscape-development", "roadside-engineering-inspection-and-site-supervision"],
  },
  {
    slug: "scaffolding-and-reinforced-concrete-construction",
    n: 3,
    title: "Scaffolding and Reinforced Concrete Construction",
    category: "Structural Engineering and Reinforced Concrete Construction",
    location: "Sri Lanka",
    sample: false,
    description:
      "This project illustrates the construction of a large circular concrete structure, featuring an extensive steel scaffolding arrangement and reinforced concrete framework. The scaffolding provides temporary working platforms and access, while the reinforcement cage forms the internal steel framework of the structure. These construction elements work together to support the building process and prepare the structure for concrete placement.",
    cover: images.scaffoldingConcrete,
    overview:
      "This project illustrates the construction of a large circular concrete structure, featuring an extensive steel scaffolding arrangement and reinforced concrete framework. The scaffolding provides temporary working platforms and access, while the reinforcement cage forms the internal steel framework of the structure. These construction elements work together to support the building process and prepare the structure for concrete placement.",
    scope: ["Scaffolding arrangement", "Reinforced concrete framework", "Reinforcement cage for the circular structure"],
    activities: [
      "Providing temporary working platforms and access with steel scaffolding",
      "Forming the internal steel framework with the reinforcement cage",
      "Coordinating these elements to support the building process",
      "Preparing the structure for concrete placement",
    ],
    gallery: [images.scaffoldingConcrete],
    info: [
      { label: "Service Area", value: "Building and Industrial Construction" },
      { label: "Project Type", value: "Circular reinforced concrete structure" },
      { label: "Status", value: "Site photograph" },
    ],
    related: ["fresh-concrete-temperature-monitoring", "metal-fabrication-and-spiral-staircase-installation", "civil-engineering-works-and-equipment-installation"],
  },
  {
    slug: "fresh-concrete-temperature-monitoring",
    n: 4,
    title: "Fresh Concrete Temperature Monitoring",
    category: "Concrete Technology and Construction Quality Control",
    location: "Sri Lanka",
    sample: false,
    portrait: true,
    photoAspect: "821 / 1094",
    focus: "center 45%",
    description:
      "An example of on-site concrete quality monitoring using a digital probe thermometer inserted directly into a fresh concrete mixture. The recorded temperature in this photograph is approximately 29.3°C. Monitoring concrete temperature is important because temperature influences the setting process, workability and development of concrete strength. This check complements other quality control procedures, such as the slump test, during construction.",
    cover: images.concreteTemperature,
    overview:
      "An example of on-site concrete quality monitoring using a digital probe thermometer inserted directly into a fresh concrete mixture. The recorded temperature in this photograph is approximately 29.3°C. Monitoring concrete temperature is important because temperature influences the setting process, workability and development of concrete strength. This check complements other quality control procedures, such as the slump test, during construction.",
    scope: [
      "On-site concrete quality monitoring",
      "Fresh concrete temperature measurement",
      "Support for other quality control procedures",
    ],
    activities: [
      "Inserting a digital probe thermometer directly into fresh concrete",
      "Recording the concrete temperature (approximately 29.3°C in this photograph)",
      "Considering the effect of temperature on setting, workability and strength development",
      "Complementing other quality control checks such as the slump test",
    ],
    gallery: [images.concreteTemperature],
    info: [
      { label: "Service Area", value: "Engineering Consultancy" },
      { label: "Project Type", value: "Concrete quality monitoring" },
      { label: "Status", value: "Site photograph" },
    ],
    related: ["scaffolding-and-reinforced-concrete-construction", "metal-fabrication-and-spiral-staircase-installation", "courtyard-paving-and-landscape-development"],
  },
  {
    slug: "roadside-engineering-inspection-and-site-supervision",
    n: 5,
    title: "Roadside Engineering Inspection and Site Supervision",
    category: "Civil Engineering, Site Supervision and Construction Management",
    location: "Sri Lanka",
    sample: false,
    description:
      "A field inspection involving engineering personnel reviewing existing roadside conditions and infrastructure requirements. Technical drawings are used alongside actual site observations to understand the proposed work and identify potential construction considerations. This process helps ensure that engineering plans are properly assessed against real-world site conditions before implementation.",
    cover: images.roadsideInspection,
    overview:
      "A field inspection involving engineering personnel reviewing existing roadside conditions and infrastructure requirements. Technical drawings are used alongside actual site observations to understand the proposed work and identify potential construction considerations. This process helps ensure that engineering plans are properly assessed against real-world site conditions before implementation.",
    scope: [
      "Field inspection of roadside conditions",
      "Review of infrastructure requirements",
      "Assessment of engineering plans against site conditions",
    ],
    activities: [
      "Reviewing existing roadside conditions and infrastructure requirements",
      "Using technical drawings alongside actual site observations",
      "Identifying potential construction considerations",
      "Assessing engineering plans against real-world conditions before implementation",
    ],
    gallery: [images.roadsideInspection],
    info: [
      { label: "Service Area", value: "Engineering Consultancy" },
      { label: "Project Type", value: "Infrastructure project" },
      { label: "Status", value: "Site photograph" },
    ],
    related: ["reinforced-concrete-construction", "courtyard-paving-and-landscape-development", "concrete-slump-test-and-workability-assessment"],
  },
  {
    slug: "civil-engineering-works-and-equipment-installation",
    n: 6,
    title: "Civil Engineering Works and Equipment Installation",
    category: "Civil Engineering, Site Supervision and Construction Management",
    location: "Sri Lanka",
    sample: false,
    portrait: true,
    focus: "center 40%",
    description:
      "This project showcases the development of a multi-level civil engineering facility, incorporating concrete structures, steel gantry frameworks and temporary construction platforms. The work demonstrates the coordination between structural construction and the installation of large engineering equipment. Proper integration of these elements is essential for developing functional industrial and infrastructure facilities.",
    cover: images.civilWorks,
    overview:
      "This project showcases the development of a multi-level civil engineering facility, incorporating concrete structures, steel gantry frameworks and temporary construction platforms. The work demonstrates the coordination between structural construction and the installation of large engineering equipment. Proper integration of these elements is essential for developing functional industrial and infrastructure facilities.",
    scope: [
      "Multi-level civil engineering facility",
      "Concrete structures and steel gantry frameworks",
      "Temporary construction platforms",
      "Installation of large engineering equipment",
    ],
    activities: [
      "Developing a multi-level civil engineering facility",
      "Incorporating concrete structures, steel gantry frameworks and temporary construction platforms",
      "Coordinating structural construction with the installation of large engineering equipment",
      "Integrating these elements to develop functional industrial and infrastructure facilities",
    ],
    gallery: [images.civilWorks],
    info: [
      { label: "Service Area", value: "Engineering Consultancy" },
      { label: "Project Type", value: "Industrial / infrastructure facility" },
      { label: "Status", value: "Site photograph" },
    ],
    related: ["building-construction-and-site-equipment", "metal-fabrication-and-spiral-staircase-installation", "reinforced-concrete-construction"],
  },
  {
    slug: "roadside-pipeline-and-valve-installation",
    n: 7,
    title: "Roadside Pipeline and Valve Installation",
    category: "Water Supply Engineering and Pipeline Infrastructure",
    location: "Sri Lanka",
    sample: false,
    description:
      "This project illustrates the installation and assembly of a roadside pipeline connection incorporating ductile iron (DI) pipes, flanged joints and valve components. Bolted flange connections provide secure and maintainable joints between pipeline sections and associated equipment. Such installations are important in water distribution and fire protection networks, where reliable connections and accessible control valves are essential for system operation.",
    cover: images.pipelineValve,
    overview:
      "This project illustrates the installation and assembly of a roadside pipeline connection incorporating ductile iron (DI) pipes, flanged joints and valve components. Bolted flange connections provide secure and maintainable joints between pipeline sections and associated equipment. Such installations are important in water distribution and fire protection networks, where reliable connections and accessible control valves are essential for system operation.",
    scope: [
      "Roadside pipeline connection installation",
      "Ductile iron (DI) pipes, flanged joints and valve components",
      "Water distribution and fire protection networks",
    ],
    activities: [
      "Installation and assembly of a roadside pipeline connection",
      "Bolted flange connections between pipeline sections and associated equipment",
      "Fitting of valve components for system control",
    ],
    gallery: [images.pipelineValve],
    info: [
      { label: "Service Area", value: "Water Supply and Wastewater" },
      { label: "Project Type", value: "Pipeline installation" },
      { label: "Status", value: "Site photograph" },
    ],
    related: ["underground-pipeline-connections-and-pressure-testing-preparation", "site-excavation-and-ground-preparation", "civil-engineering-works-and-equipment-installation"],
  },
  {
    slug: "underground-pipeline-connections-and-pressure-testing-preparation",
    n: 8,
    title: "Underground Pipeline Connections and Pressure Testing Preparation",
    category: "Water Supply Engineering and Pipeline Infrastructure",
    location: "Sri Lanka",
    sample: false,
    portrait: true,
    focus: "center 38%",
    description:
      "A detailed view of an underground pipeline connection featuring a bolted flange assembly, connecting pipework and steel restraint rods anchored to a concrete block. The concrete block and restraint arrangement help resist forces generated within the pressurised pipeline, particularly at connections and changes in direction. The photograph demonstrates important installation details that need to be considered when constructing durable underground water supply systems.",
    cover: images.undergroundPipeline,
    overview:
      "A detailed view of an underground pipeline connection featuring a bolted flange assembly, connecting pipework and steel restraint rods anchored to a concrete block. The concrete block and restraint arrangement help resist forces generated within the pressurised pipeline, particularly at connections and changes in direction. The photograph demonstrates important installation details that need to be considered when constructing durable underground water supply systems.",
    scope: [
      "Underground pipeline connections",
      "Bolted flange assembly and connecting pipework",
      "Steel restraint rods anchored to a concrete block",
    ],
    activities: [
      "Assembly of a bolted flange connection in an excavated trench",
      "Installing connecting pipework",
      "Anchoring steel restraint rods to a concrete block",
      "Restraining the pressurised pipeline at connections and changes in direction",
    ],
    gallery: [images.undergroundPipeline],
    info: [
      { label: "Service Area", value: "Water Supply and Wastewater" },
      { label: "Project Type", value: "Underground pipeline installation" },
      { label: "Status", value: "Site photograph" },
    ],
    related: ["roadside-pipeline-and-valve-installation", "site-excavation-and-ground-preparation", "civil-engineering-works-and-equipment-installation"],
  },
  {
    slug: "site-excavation-and-ground-preparation",
    n: 9,
    title: "Site Excavation and Ground Preparation",
    category: "Civil Engineering, Site Supervision and Construction Management",
    location: "Sri Lanka",
    sample: false,
    description:
      "An example of excavation work carried out during the early stages of construction. The photograph shows a carefully formed trench with exposed soil layers and workers carrying out excavation activities in a confined area. Excavation is an important civil engineering operation used to prepare the ground for foundations, underground structures and other below-ground construction works.",
    cover: images.siteExcavation,
    overview:
      "An example of excavation work carried out during the early stages of construction. The photograph shows a carefully formed trench with exposed soil layers and workers carrying out excavation activities in a confined area. Excavation is an important civil engineering operation used to prepare the ground for foundations, underground structures and other below-ground construction works.",
    scope: [
      "Excavation in the early stages of construction",
      "Trench formation",
      "Ground preparation for foundations and below-ground works",
    ],
    activities: [
      "Forming a carefully shaped trench",
      "Excavation activities carried out in a confined area",
      "Exposing soil layers during excavation",
      "Preparing the ground for foundations, underground structures and other below-ground construction works",
    ],
    gallery: [images.siteExcavation],
    info: [
      { label: "Service Area", value: "Building and Industrial Construction" },
      { label: "Project Type", value: "Excavation works" },
      { label: "Status", value: "Site photograph" },
    ],
    related: ["roadside-pipeline-and-valve-installation", "underground-pipeline-connections-and-pressure-testing-preparation", "courtyard-paving-and-landscape-development"],
  },
  {
    slug: "building-construction-and-site-equipment",
    n: 10,
    title: "Building Construction and Site Equipment",
    category: "Structural Engineering and Reinforced Concrete Construction",
    location: "Sri Lanka",
    sample: false,
    portrait: true,
    focus: "center 65%",
    description:
      "A practical example of multi-storey building construction, showcasing reinforced concrete columns, beams and floor structures. The photograph also highlights the use of tubular scaffolding, temporary access platforms and concrete mixing equipment. These construction activities demonstrate how structural components and site machinery contribute to the development of safe and functional buildings.",
    cover: images.siteEquipment,
    overview:
      "A practical example of multi-storey building construction, showcasing reinforced concrete columns, beams and floor structures. The photograph also highlights the use of tubular scaffolding, temporary access platforms and concrete mixing equipment. These construction activities demonstrate how structural components and site machinery contribute to the development of safe and functional buildings.",
    scope: [
      "Multi-storey building construction",
      "Reinforced concrete columns, beams and floor structures",
      "Scaffolding, temporary access platforms and concrete mixing equipment",
    ],
    activities: [
      "Constructing reinforced concrete columns, beams and floor structures",
      "Using tubular scaffolding and temporary access platforms",
      "Using concrete mixing equipment on site",
      "Combining structural components and site machinery to build safe and functional buildings",
    ],
    gallery: [images.siteEquipment],
    info: [
      { label: "Service Area", value: "Building and Industrial Construction" },
      { label: "Project Type", value: "Multi-storey building" },
      { label: "Status", value: "Site photograph" },
    ],
    related: ["metal-fabrication-and-spiral-staircase-installation", "civil-engineering-works-and-equipment-installation", "reinforced-concrete-construction"],
  },
  {
    slug: "metal-fabrication-and-spiral-staircase-installation",
    n: 11,
    title: "Metal Fabrication and Spiral Staircase Installation",
    category: "Metal Fabrication, Architectural and Building Improvement Works",
    location: "Sri Lanka",
    sample: false,
    portrait: true,
    focus: "center 45%",
    description:
      "This project features a compact metal spiral staircase designed to connect two different building levels while making efficient use of limited space. The staircase incorporates a central supporting column, individually arranged steel steps, a curved handrail and protective vertical balusters. The design demonstrates practical metal fabrication and structural detailing for safe and space-efficient vertical access.",
    cover: images.spiralStaircase,
    overview:
      "This project features a compact metal spiral staircase designed to connect two different building levels while making efficient use of limited space. The staircase incorporates a central supporting column, individually arranged steel steps, a curved handrail and protective vertical balusters. The design demonstrates practical metal fabrication and structural detailing for safe and space-efficient vertical access.",
    scope: [
      "Compact metal spiral staircase",
      "Central support column, steel steps, curved handrail and balusters",
      "Safe, space-efficient vertical access between building levels",
    ],
    activities: [
      "Fabrication and installation of a spiral staircase connecting two building levels",
      "Central supporting column carrying the staircase",
      "Individually arranged steel steps",
      "Curved handrail with protective vertical balusters",
    ],
    gallery: [images.spiralStaircase],
    info: [
      { label: "Service Area", value: "Building and Industrial Construction" },
      { label: "Project Type", value: "Metal fabrication / staircase" },
      { label: "Status", value: "Site photograph" },
    ],
    related: ["building-construction-and-site-equipment", "scaffolding-and-reinforced-concrete-construction", "rooftop-terrace-and-balcony-development"],
  },
  {
    slug: "courtyard-paving-and-landscape-development",
    n: 12,
    title: "Courtyard Paving and Landscape Development",
    category: "Metal Fabrication, Architectural and Building Improvement Works",
    location: "Sri Lanka",
    sample: false,
    description:
      "This project showcases the installation of interlocking concrete paving blocks to create a durable and visually organised courtyard surface. Different paving colours and patterns are used to enhance the appearance of the outdoor area, while drainage provisions help manage surface water. The work demonstrates how civil engineering and landscaping elements can be combined to create practical and attractive outdoor spaces.",
    cover: images.courtyardPaving,
    overview:
      "This project showcases the installation of interlocking concrete paving blocks to create a durable and visually organised courtyard surface. Different paving colours and patterns are used to enhance the appearance of the outdoor area, while drainage provisions help manage surface water. The work demonstrates how civil engineering and landscaping elements can be combined to create practical and attractive outdoor spaces.",
    scope: [
      "Interlocking concrete paving block installation",
      "Paving colours and patterns for the outdoor area",
      "Drainage provisions for surface water",
      "Civil engineering and landscaping elements combined",
    ],
    activities: [
      "Installing interlocking concrete paving blocks",
      "Forming a durable and visually organised courtyard surface",
      "Using different paving colours and patterns to enhance the outdoor area",
      "Providing drainage to help manage surface water",
    ],
    gallery: [images.courtyardPaving],
    info: [
      { label: "Service Area", value: "Building and Industrial Construction" },
      { label: "Project Type", value: "Paving and landscaping works" },
      { label: "Status", value: "Site photograph" },
    ],
    related: ["roadside-engineering-inspection-and-site-supervision", "concrete-slump-test-and-workability-assessment", "site-excavation-and-ground-preparation"],
  },
  {
    slug: "rooftop-terrace-and-balcony-development",
    n: 13,
    title: "Rooftop Terrace and Balcony Development",
    category: "Metal Fabrication, Architectural and Building Improvement Works",
    location: "Sri Lanka",
    sample: false,
    portrait: true,
    photoAspect: "539 / 719",
    focus: "center 40%",
    description:
      "A residential building improvement project featuring an elevated rooftop terrace, metal safety fencing and decorative balcony railings. The installation of these elements helps define outdoor living spaces while providing protective boundaries around elevated areas. The photograph demonstrates practical building improvement work that combines metal fabrication, architectural detailing and functional space development.",
    cover: images.rooftopTerrace,
    overview:
      "A residential building improvement project featuring an elevated rooftop terrace, metal safety fencing and decorative balcony railings. The installation of these elements helps define outdoor living spaces while providing protective boundaries around elevated areas. The photograph demonstrates practical building improvement work that combines metal fabrication, architectural detailing and functional space development.",
    scope: [
      "Elevated rooftop terrace",
      "Metal safety fencing",
      "Decorative balcony railings",
      "Metal fabrication, architectural detailing and functional space development",
    ],
    activities: [
      "Installing metal safety fencing around the elevated terrace",
      "Installing decorative balcony railings",
      "Defining outdoor living spaces",
      "Providing protective boundaries around elevated areas",
    ],
    gallery: [images.rooftopTerrace],
    info: [
      { label: "Service Area", value: "Building and Industrial Construction" },
      { label: "Project Type", value: "Building improvement works" },
      { label: "Status", value: "Site photograph" },
    ],
    related: ["metal-fabrication-and-spiral-staircase-installation", "courtyard-paving-and-landscape-development", "reinforced-concrete-construction"],
  },
];

/** True while any fictional demo entry exists; the portfolio/home demo notices only show then. */
export const hasSampleProjects = projects.some((p) => p.sample !== false);
export const getProject = (slug: string) => projects.find((p) => p.slug === slug);
export const featuredProjects = [0, 1, 4, 6, 10, 2].map((i) => projects[i]);
