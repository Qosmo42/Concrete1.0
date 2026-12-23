import { Briefcase08Icon, CodeXmlIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import type { Experience } from "@/features/portfolio/types/experiences"

export const EXPERIENCES: Experience[] = [
  {
    id: "created-ai",
    companyName: "Created AI",
    companyIcon: <HugeiconsIcon icon={Briefcase08Icon} strokeWidth={1.75} />,
    location: "United States",
    locationType: "Remote",
    positions: [
      {
        id: "1",
        title: "Software Architect",
        employmentPeriod: {
          start: "09.2024",
        },
        employmentType: "Full-time",
        icon: <HugeiconsIcon icon={CodeXmlIcon} strokeWidth={1.75} />,
        description: `- Scaled a multi-modal GenAI platform to **120K+ weekly assets** on GCP.
- Cut **p95 generation latency by 66%** via model routing and semantic caching.
- Reduced GPU & inference spend by **28%** with autoscaled worker pools.`,
        skills: [
          "Multi-Modal GenAI",
          "Vertex AI",
          "LLM Orchestration",
          "Semantic Caching",
          "Python",
          "GCP",
        ],
        isExpanded: true,
      },
    ],
    isCurrentEmployer: true,
  },
  {
    id: "drawify",
    companyName: "Drawify",
    companyIcon: <HugeiconsIcon icon={Briefcase08Icon} strokeWidth={1.75} />,
    locationType: "Remote",
    positions: [
      {
        id: "1",
        title: "Senior Software Engineer",
        employmentPeriod: {
          start: "09.2022",
          end: "08.2024",
        },
        employmentType: "Full-time",
        icon: <HugeiconsIcon icon={CodeXmlIcon} strokeWidth={1.75} />,
        description: `- Lifted paid upgrades by **18%** with AI-assisted illustration and semantic search.
- Sped up AI rendering and exports **3× for 50K+ users** on AWS pipelines.
- Re-architected the Canvas / WebGL loop to a steady **60 FPS** with Web Workers.`,
        skills: [
          "RAG & pgvector",
          "LLM APIs",
          "Image Generation",
          "Python",
          "TypeScript",
          "AWS Lambda",
        ],
        isExpanded: true,
      },
    ],
  },
  {
    id: "mydesigns",
    companyName: "MyDesigns",
    companyIcon: <HugeiconsIcon icon={Briefcase08Icon} strokeWidth={1.75} />,
    location: "United States",
    locationType: "Remote",
    positions: [
      {
        id: "1",
        title: "Full Stack Engineer",
        employmentPeriod: {
          start: "11.2019",
          end: "08.2022",
        },
        employmentType: "Full-time",
        icon: <HugeiconsIcon icon={CodeXmlIcon} strokeWidth={1.75} />,
        description: `- Built an automated image & mockup pipeline processing **25K+ images/hour**.
- Cut catalog sync errors by **70%** across **8,000+** Etsy & Shopify stores.
- Lowered peak DB CPU load by **42%** via query tuning and PostgreSQL partitioning.`,
        skills: [
          "TypeScript",
          "Python",
          "NestJS",
          "Next.js",
          "PostgreSQL",
          "AWS ECS",
        ],
        isExpanded: true,
      },
    ],
  },
  {
    id: "eatos",
    companyName: "eatOS (Restaurants Made Simple)",
    companyIcon: <HugeiconsIcon icon={Briefcase08Icon} strokeWidth={1.75} />,
    location: "Peru",
    locationType: "Remote",
    positions: [
      {
        id: "1",
        title: "Software Engineer",
        employmentPeriod: {
          start: "08.2017",
          end: "10.2019",
        },
        employmentType: "Full-time",
        icon: <HugeiconsIcon icon={CodeXmlIcon} strokeWidth={1.75} />,
        description: `- Halved order sync times with real-time React and WebSocket services.
- Reached **99.9% checkout uptime** with fault-tolerant Stripe integrations.
- Cut production bugs by **35%** with Docker and automated Playwright E2E tests.`,
        skills: [
          "TypeScript",
          "React",
          "Node.js",
          "WebSockets",
          "Stripe",
          "Playwright",
        ],
        isExpanded: true,
      },
    ],
  },
]
