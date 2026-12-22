// =====================================================================
// DEMO IMAGES – every photo is a local, pre-compressed WebP file in /public/images
// (fast: no third-party requests). The stock photos in /public/images/stock are
// royalty-free Unsplash photographs used as placeholders; the hero is the
// client-supplied photo. To replace any photo, drop your file into /public/images
// and change its path here (e.g. "/images/my-project.webp").
// =====================================================================

export const FALLBACK_IMAGE = "/placeholders/blueprint.svg";

/** Stock photo names -> /public/images/stock/<name>.webp */
const stock = [
  "blueprint", // engineer reviewing plans
  "drawingDesk", // technical drawing desk
  "estimate", // documents / estimates
  "rebar", // site workers, rebar
  "siteTeam", // team on site
  "scaffoldCranes", // cranes + frame
  "craneUp", // tower crane
  "frame", // building frame
  "renovation", // renovation works
  "excavation", // earthworks
  "pipes", // pipework
  "houseDusk", // modern house
  "villa", // white villa
  "poolHouse", // two-storey residence
  "modernHouse", // contemporary house
  "whiteHouse", // white residence
  "greenHouse", // family residence
  "towers", // commercial towers
  "glass", // glass commercial
  "apartments", // multi-storey
  "darkBuilding", // office block
  "parking", // concrete structure
] as const;

type StockName = (typeof stock)[number];

// The optional width argument is kept so callers like img.blueprint(900) still work;
// Next.js picks the right delivered size from each <Image sizes>.
export const img = Object.fromEntries(
  stock.map((name) => [name, () => `/images/stock/${name}.webp`]),
) as Record<StockName, (w?: number) => string>;

/** Home-page hero slider: photos (1672×941 WebP for client photos) with the caption shown under each. */
export const heroSlides = [
  {
    src: "/images/hero/hero-1-metal-fabrication.webp",
    alt: "Modern steel and glass building with a metal spiral staircase and paved courtyard",
    caption: "Metal Fabrication, Architectural and Building Improvement Works",
  },
  {
    src: "/images/stock/houseDusk.webp", // placeholder stock photo – replace with a client project photo (1672×941)
    alt: "Modern two-storey family home with warm interior lighting at dusk",
    caption: "Residential Building Consultancy and Site Supervision",
  },
  {
    src: "/images/stock/renovation.webp", // placeholder stock photo
    alt: "Home renovation in progress with an opened-up wall and temporary timber supports",
    caption: "Renovation and Building Improvement Works",
  },
  {
    src: "/images/stock/drawingDesk.webp", // placeholder stock photo
    alt: "Engineer drawing building plans by hand on a desk",
    caption: "Plan Drawings, Estimates and BOQs for Homes and Small Buildings",
  },
  {
    src: "/images/hero/hero-5-concrete-qc.webp",
    alt: "Concrete laboratory with a slump cone, digital thermometer, test cubes and a compression testing machine",
    caption: "Concrete Technology and Construction Quality Control",
  },
] as const;

export const images = {
  logo: "/images/logo-consultancy.png", // brand logo (845×291, transparent background)
  logoNavy: "/images/logo-consultancy-navy.png", // logo with the blue parts removed (animated logo base)
  logoBlue: "/images/logo-consultancy-blue.png", // only the blue parts, used as a mask for the animated shimmer
  logoLight: "/images/logo-consultancy-light.png", // reversed (white) logo for dark areas (436×153, transparent)
  reinforcedConcrete: "/images/projects/reinforced-concrete-site.webp", // real site photograph (reinforcement + formwork)
  scaffoldingConcrete: "/images/projects/scaffolding-reinforced-concrete.webp", // real site photograph (scaffolding + reinforcement cage)
  siteEquipment: "/images/projects/building-construction-site-equipment.webp", // real site photograph, PORTRAIT (scaffolding, ladder, concrete mixer)
  roadsideInspection: "/images/projects/roadside-engineering-inspection.webp", // real site photograph (roadside inspection)
  civilWorks: "/images/projects/civil-works-equipment-installation.webp", // real site photograph, PORTRAIT (blue facility + steel gantry)
  siteExcavation: "/images/projects/site-excavation-ground-preparation.webp", // real site photograph (excavated trench, date stamp cropped off)
  pipelineValve: "/images/projects/roadside-pipeline-valve-installation.webp", // real site photograph (roadside DI pipeline + valve installation)
  undergroundPipeline: "/images/projects/underground-pipeline-connection.webp", // real site photograph, PORTRAIT (flanged connection + restraint rods on concrete block)
  spiralStaircase: "/images/projects/metal-spiral-staircase.webp", // real site photograph, PORTRAIT (metal spiral staircase)
  courtyardPaving: "/images/projects/courtyard-paving-landscape.webp", // real site photograph (interlocking paving block courtyard)
  rooftopTerrace: "/images/projects/rooftop-terrace-balcony.webp", // real site photograph, PORTRAIT 3:4 (rooftop terrace, safety fencing, balcony railings)
  slumpTest: "/images/projects/concrete-slump-test.webp", // real site photograph, PORTRAIT 3:4 (concrete slump cone)
  concreteTemperature: "/images/projects/fresh-concrete-temperature.webp", // real site photograph, PORTRAIT 3:4 (digital probe thermometer in fresh concrete)
  engineerPortrait: "/images/eng-kularathne.png", // real portrait of the engineer (1121×1403, 4:5)
  ctaBackground: img.scaffoldCranes(),
  about: img.blueprint(),
  mapPlaceholder: "/placeholders/blueprint.svg",
};
