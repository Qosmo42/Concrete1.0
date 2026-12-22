// DEMO CONTENT – service descriptions are sample wording; replace/edit as required.
import { img } from "./images";

export type Service = {
  slug: string;
  number: string;
  title: string;
  icon: string;
  short: string;
  image: string;
  imageAlt: string;
  highlights: string[]; // first 3 used on cards
  deliverables: string[];
  overview: string;
  cta: string;
  inquiryValue: string; // matches inquiry dropdown
};

export const services: Service[] = [
  {
    slug: "engineering-consultancy",
    number: "01",
    title: "Engineering Consultancy",
    icon: "compass",
    short:
      "Professional civil engineering advice and consultancy support to help clients plan, coordinate, and manage construction-related activities.",
    image: img.blueprint(1200),
    imageAlt: "Civil engineer reviewing construction plans",
    highlights: [
      "Technical Advice",
      "Engineering Guidance",
      "Construction Planning",
      "Design Coordination",
      "Project Technical Support",
      "Construction-Related Recommendations",
    ],
    deliverables: [
      "Written or verbal technical advice on your construction requirements",
      "Review of available plans and project information",
      "Construction planning guidance and sequencing recommendations",
      "Coordination support between design and construction needs",
      "Practical recommendations to help you make informed decisions",
    ],
    overview:
      "Whether you are planning a first home or a larger development, early engineering advice helps avoid costly mistakes. We review your requirements, explain the technical considerations in plain language, and provide practical recommendations drawn from decades of site experience.",
    cta: "Request Engineering Consultancy",
    inquiryValue: "Engineering Consultancy",
  },
  {
    slug: "building-construction",
    number: "02",
    title: "Building & Industrial Construction",
    icon: "hardhat",
    short:
      "Construction planning and supervision for residential, commercial, institutional and industrial buildings, focused on building quality, project requirements, and construction standards.",
    image: img.siteTeam(1200),
    imageAlt: "Construction site inspection and supervision",
    highlights: [
      "Construction Supervision",
      "Construction Estimates",
      "Building Quality Checks",
      "Site Inspection",
      "Construction Progress Monitoring",
      "Project Support",
      "Residential, Commercial & Institutional Buildings",
      "Industrial Buildings, Warehouses & Factories",
    ],
    deliverables: [
      "Construction planning and supervision for residential, commercial, institutional and industrial buildings",
      "Foundations, reinforced-concrete works, structural steelwork, roofing and architectural finishes",
      "Warehouse, factory, apartment, hospital, educational and commercial building project support",
      "Site visits and inspections according to the agreed scope",
      "Quality checks on key construction activities",
      "Progress monitoring against the agreed project requirements",
      "Technical clarification for contractors and owners",
      "Construction estimates to support budgeting",
    ],
    overview:
      "Good supervision protects both your investment and the finished quality of the building. We provide independent, practical construction consultancy and supervision support so that work on site follows the project requirements and accepted construction practice.",
    cta: "Request Building Consultancy",
    inquiryValue: "Building and Industrial Construction",
  },
  {
    slug: "water-supply-and-drainage",
    number: "03",
    title: "Water Supply & Wastewater Infrastructure",
    icon: "droplets",
    short:
      "Professional consultancy and project support for water supply and wastewater infrastructure: pipelines, pumping stations, sewer networks, drainage works and associated civil construction.",
    image: img.pipes(1200),
    imageAlt: "Pipework and water supply infrastructure",
    highlights: [
      "Water Supply Pipeline Works",
      "Drainage-Related Consultancy",
      "Quantity Estimates",
      "Pipeline Project Support",
      "Technical Recommendations",
      "Infrastructure-Related Assistance",
      "Manholes, Pumping Stations & Sewer Networks",
      "Water Tower Construction Coordination",
    ],
    deliverables: [
      "Transmission and distribution pipeline installation support, including DI/PVC pipes, fittings, specials and valves",
      "Manholes, pumping stations, sewer networks, trenchless pipe-laying and associated civil works",
      "Inspection, testing, defect identification, rectification and handover support",
      "Coordination of water tower and related water-supply infrastructure construction",
      "Consultancy on pipeline and drainage works",
      "Quantity estimates for materials and works",
      "Technical recommendations to support project decisions",
      "Support for planning and monitoring infrastructure activities",
      "Assistance with infrastructure-related project requirements",
    ],
    overview:
      "Water supply and drainage projects demand careful planning and accurate quantities. We support communities, developers and contractors with practical consultancy for pipeline works, drainage improvements and the construction activities that accompany them.",
    cta: "Discuss Your Infrastructure Project",
    inquiryValue: "Water Supply and Wastewater",
  },
  {
    slug: "estimation-and-boqs",
    number: "04",
    title: "Estimation & BOQs",
    icon: "calculator",
    short:
      "Professional construction cost estimation and quantity calculation services to support effective construction budgeting and planning.",
    image: img.estimate(1200),
    imageAlt: "Cost estimation documents and drawings",
    highlights: [
      "Bills of Quantities (BOQs)",
      "Construction Cost Estimates",
      "Material Quantity Calculations",
      "Labour and Construction Cost Estimates",
      "Project Quotations",
      "Budget Planning Support",
    ],
    deliverables: [
      "Bills of Quantities prepared from your drawings",
      "Material quantity calculations",
      "Itemised construction cost estimates",
      "Labour and construction cost considerations",
      "Support for comparing contractor quotations and planning your budget",
    ],
    overview:
      "A clear estimate lets you plan with confidence. Using your drawings and project requirements, we prepare structured quantity calculations and cost estimates so you understand the likely scope of cost before construction begins.",
    cta: "Request a Cost Estimate",
    inquiryValue: "Estimation and BOQs",
  },
  {
    slug: "construction-and-project-management",
    number: "05",
    title: "Construction & Project Management",
    icon: "clipboard",
    short:
      "Project planning, programme management and site supervision, coordinating contractors, consultants, clients and authorities from start to completion.",
    image: img.siteTeam(1200),
    imageAlt: "Project team coordinating on a construction site",
    highlights: [
      "Project Planning & Programming",
      "Master Programmes & Cash-Flow Forecasts",
      "Site Supervision & Progress Monitoring",
      "Coordination Meetings & Reporting",
      "Contractor, Consultant & Client Coordination",
      "Authority Coordination",
    ],
    deliverables: [
      "Project planning, implementation support and construction programming",
      "Preparation and monitoring of master programmes, resource schedules and cash-flow forecasts",
      "Site supervision, progress monitoring, coordination meetings and reporting",
      "Contractor, consultant, client and authority coordination",
    ],
    overview:
      "Well-managed projects finish on time and within budget. We help you plan the work, set realistic programmes, monitor progress on site and keep every party coordinated, so problems are identified and resolved early.",
    cta: "Discuss Your Project Management Needs",
    inquiryValue: "Construction and Project Management",
  },
  {
    slug: "roads-bridges-and-civil-infrastructure",
    number: "06",
    title: "Roads, Bridges & Civil Infrastructure",
    icon: "road",
    short:
      "Consultancy and construction quality support for road rehabilitation, new roads, drainage structures, retaining walls and bridge-related civil works.",
    image: "/images/projects/roadside-engineering-inspection.webp",
    imageAlt: "Engineers inspecting roadside works against technical drawings",
    highlights: [
      "Road Rehabilitation & Widening",
      "Earthworks & Pavement Works",
      "Drainage, Culverts & Retaining Walls",
      "Bridge-Related Civil Works",
      "Survey, Alignment & Level Controls",
      "Pavement Testing",
    ],
    deliverables: [
      "Road rehabilitation, upgrading, widening and new construction support",
      "Earthworks, subgrade and sub-base preparation, aggregate base, asphalt and concrete pavement works",
      "Drainage structures, culverts, retaining walls, bridge-related civil works and access roads",
      "Survey coordination, alignment and level controls, pavement testing and construction quality monitoring",
    ],
    overview:
      "Roads, bridges and drainage structures need accurate levels, sound materials and disciplined supervision. We support clients and contractors with practical engineering oversight from earthworks to final pavement, with quality monitoring at each stage.",
    cta: "Discuss Your Infrastructure Project",
    inquiryValue: "Roads, Bridges and Civil Infrastructure",
  },
  {
    slug: "contract-commercial-and-documentation-support",
    number: "07",
    title: "Contract, Commercial & Documentation Support",
    icon: "file",
    short:
      "Review of BOQs, drawings, specifications and contracts, with programme, payment and site-record documentation support.",
    image: img.drawingDesk(1200),
    imageAlt: "Engineer preparing project drawings and documents at a desk",
    highlights: [
      "BOQ, Drawing & Specification Review",
      "Contract Requirements Review",
      "Construction Programme Preparation",
      "Progress Claims & Interim Payments",
      "Rate Analysis & Resource Planning",
      "Quality & Handover Records",
    ],
    deliverables: [
      "Review of BOQs, drawings, specifications and contract requirements",
      "Construction programme preparation, progress claims and interim payment documentation",
      "Rate analysis, quantity and resource planning, site records and correspondence",
      "Quality records, inspection documentation, non-conformance reporting and handover records",
    ],
    overview:
      "Clear records and sound commercial documentation protect every party to a contract. We review project documents, prepare programmes and claims, and maintain the site and quality records that keep a project well documented through to handover.",
    cta: "Request Documentation Support",
    inquiryValue: "Contract, Commercial and Documentation Support",
  },
  {
    slug: "quality-safety-and-environmental-coordination",
    number: "08",
    title: "Quality, Safety & Environmental Coordination",
    icon: "shield",
    short:
      "Quality assurance monitoring, material and workmanship inspection, and health, safety and environmental coordination during construction.",
    image: "/images/hero/hero-5-concrete-qc.webp",
    imageAlt: "Concrete laboratory with slump cone, test cubes and a compression testing machine",
    highlights: [
      "Quality Assurance & Control Monitoring",
      "Material & Workmanship Inspection",
      "Field & Laboratory Testing Coordination",
      "Health, Safety & Environmental Coordination",
      "Defect Rectification Monitoring",
      "Completion Documentation",
    ],
    deliverables: [
      "Quality assurance and quality control monitoring",
      "Material and workmanship inspection and coordination of field and laboratory testing",
      "Health, safety and environmental coordination during construction",
      "Defect rectification monitoring and completion documentation",
    ],
    overview:
      "Quality and safety are built in during construction, not added afterwards. We inspect materials and workmanship, coordinate testing, support safe and environmentally responsible site practice, and follow defects through to rectification and completion.",
    cta: "Request Quality Support",
    inquiryValue: "Quality, Safety and Environmental Coordination",
  },
];

/** Sectors of experience (shown on the Services page). */
export const sectors = [
  { icon: "droplets", label: "Water supply and wastewater management" },
  { icon: "road", label: "Highways, provincial roads and access roads" },
  { icon: "bridge", label: "Bridges, culverts and drainage infrastructure" },
  { icon: "building", label: "Residential, commercial and institutional buildings" },
  { icon: "factory", label: "Industrial buildings, warehouses and factories" },
  { icon: "zap", label: "Power generation and energy-related civil works" },
  { icon: "anchor", label: "Ports, airport-related and other infrastructure works" },
];

export const getService = (slug: string) => services.find((s) => s.slug === slug);
