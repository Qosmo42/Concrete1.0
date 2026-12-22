import type { Content } from "@/lib/content";

/** Isi yang tampil selama belum ada yang disimpan dari dashboard atau API. */
export const DEFAULT_CONTENT: Content = {
  hero: {
    title: "Turning complex data into",
    titleEmphasis: "meaningful impact.",
    lead: "I'm Alfian Firdaus, a Hydrologist and GIS Specialist working across water resources, geospatial analysis, and environmental & social assessment.",
    meta: ["INDONESIA & SOUTHEAST ASIA", "5+ YEARS OF EXPERIENCE"],
  },
  strip: ["WATER RESOURCES", "GEOSPATIAL ANALYSIS", "ENVIRONMENTAL ASSESSMENT", "DATA-DRIVEN INSIGHTS"],
  photos: [],
  expertise: [
    {
      icon: "⌁",
      title: "Water Resources & Hydrology",
      description: "Hydrological assessment, watershed analysis, water balance, flood studies, and water quality monitoring frameworks.",
      tags: ["HEC-HMS", "HEC-RAS", "QUAL2Kw"],
    },
    {
      icon: "⌖",
      title: "GIS & Remote Sensing",
      description: "Spatial analysis, site suitability, land-use mapping, satellite-derived indicators, and geospatial database development.",
      tags: ["ArcGIS Pro", "QGIS", "Google Earth Engine"],
    },
    {
      icon: "◌",
      title: "Environmental & Social Assessment",
      description: "Environmental and social due diligence, ESIA support, risk screening, baseline assessment, and management planning.",
      tags: ["ESIA / ESDD", "IFC Performance Standards", "ESMP"],
    },
    {
      icon: "▤",
      title: "Data & Digital Solutions",
      description: "Data validation, QA/QC, monitoring dashboards, workflow automation, and web-based geospatial communication.",
      tags: ["Python", "Power BI", "WebGIS"],
    },
  ],
  projects: [
    {
      type: "ENVIRONMENTAL & SOCIAL DUE DILIGENCE · INDONESIA",
      title: "GREM Facility — Environmental & Social Support",
      description: "Supporting environmental and social due diligence, corrective action planning, monitoring, and capacity-building activities for project sites in Indonesia.",
      tags: ["ESDD", "CAP", "Monitoring", "GIS"],
    },
    {
      type: "WATER RESOURCES · INDONESIA",
      title: "Raw Water Quality Management — Karian Multipurpose Dam",
      description: "Contributing to a raw water quality management framework, including monitoring considerations for algae, eutrophication, and sedimentation risks, alongside emergency response planning.",
      tags: ["Water Quality", "Monitoring Framework", "Risk Management"],
    },
    {
      type: "ESIA · MINING & INDUSTRY",
      title: "HPAL Project — Environmental & Social Impact Assessment",
      description: "Geospatial and environmental assessment support, including terrain and slope analysis, land-use context, and climate data review for an industrial development project.",
      tags: ["ESIA", "Spatial Analysis", "IFC PS"],
    },
    {
      type: "HYDROPOWER · INDONESIA",
      title: "Mentarang Induk Hydroelectric Power Project",
      description: "Water resources and water quality-related project support in the context of a large hydropower development and its river system.",
      tags: ["Hydropower", "Water Resources", "Baseline"],
    },
  ],
  locations: [
    {
      title: "Karian Multipurpose Dam",
      location: "Banten, Indonesia",
      category: "water",
      role: "Water quality management support",
      description: "Raw water quality management framework, including algae, eutrophication and sedimentation risk monitoring.",
      coordinates: [-6.47, 106.27],
    },
    {
      title: "GREM Facility — Toka Tindung area",
      location: "North Sulawesi, Indonesia",
      category: "esg",
      role: "Environmental & social assessment support",
      description: "Environmental and social due diligence, monitoring and corrective action planning support.",
      coordinates: [1.43, 125.13],
    },
    {
      title: "HPAL Industrial Project",
      location: "Pomalaa, Southeast Sulawesi, Indonesia",
      category: "industry",
      role: "Geospatial and environmental assessment support",
      description: "Terrain, slope, land-use context and climate data review for an industrial development project.",
      coordinates: [-4.18, 121.61],
    },
    {
      title: "Mentarang Induk Hydropower Project",
      location: "North Kalimantan, Indonesia",
      category: "energy",
      role: "Water resources and water quality project support",
      description: "Water resources and water quality-related project support in a large hydropower development context.",
      coordinates: [3.55, 116.45],
    },
  ],
  experience: [
    {
      date: "MAR 2024 — PRESENT",
      title: "SMEC — Surbana Jurong Group",
      role: "Hydrologist + GIS Specialist",
      description: "Supporting water resources, geospatial, and environmental projects through spatial analysis, technical data management, monitoring, and assessment.",
    },
    {
      date: "MAY 2023 — JAN 2024",
      title: "Directorate General of Water Resources — Ministry of Public Works",
      role: "GIS Specialist + Project Monitoring",
      description: "Supported geospatial information and project monitoring activities.",
    },
    {
      date: "APR 2021 — APR 2023",
      title: "Research and Community Service Institute — Universitas Brawijaya",
      role: "Water Resources Engineer + GIS Specialist",
      description: "Contributed to water resources engineering and geospatial work.",
    },
    {
      date: "EDUCATION",
      title: "B.Eng. in Water Resources Engineering",
      role: "Universitas Brawijaya · GPA 3.64",
      description: "Undergraduate degree in water resources engineering.",
    },
  ],
  credentials: [
    { title: "BNSP Certified Young Expert — Water Resources Engineering", detail: "2023–2028" },
    { title: "Spatial Analysis with ArcGIS Pro", detail: "Esri Indonesia" },
    { title: "WebGIS Development Bootcamp", detail: "MAPID Indonesia" },
  ],
  email: "your.email@example.com",
  socials: [{ title: "LinkedIn", url: "https://www.linkedin.com/" }],
};
