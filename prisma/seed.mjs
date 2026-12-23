import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // 1. Website Settings (Crescent & Co. editable configuration)
  await prisma.websiteSettings.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      firmName: "CRESCENT & CO.",
      tagline: "Complex Legal Challenges Understood.",
      locationsLabel: "Lagos | Abuja | London",
      officesJson: JSON.stringify([
        {
          city: "Lagos",
          country: "Nigeria",
          address: "Suite 400, Crescent Chambers, Victoria Island, Lagos (Update in Admin Settings)",
          phone: "+234 (0) 1 000 0000",
          email: "lagos@crescentandco.law",
          hours: "Monday – Friday: 8:30 AM – 6:00 PM WAT",
          mapQuery: "Victoria Island, Lagos",
        },
        {
          city: "Abuja",
          country: "Nigeria",
          address: "Central Business District, Abuja (Update in Admin Settings)",
          phone: "+234 (0) 9 000 0000",
          email: "abuja@crescentandco.law",
          hours: "Monday – Friday: 8:30 AM – 6:00 PM WAT",
          mapQuery: "Central Business District, Abuja",
        },
      ]),
      primaryAddress: "Crescent Chambers, Victoria Island, Lagos (Editable in Admin Settings)",
      primaryPhone: "+234 (0) 1 000 0000",
      primaryEmail: "enquiries@crescentandco.law",
      officeHours: "Monday – Friday: 8:30 AM – 6:00 PM",
      heroHeadline: "A fresh",
      heroAccentWord: "perspective.",
      heroSubheadline: "Complex Legal Challenges Understood.",
      heroIntro:
        "Crescent & Co. advises corporations, institutions, investors, and private clients on consequential transactions, regulatory strategy, and complex disputes.",
      aboutEyebrow: "About Us",
      aboutHeadline: "Strategic counsel built on clarity and discretion",
      aboutSummary:
        "Crescent & Co. is a modern commercial and private-client law firm combining rigorous legal analysis with sharp commercial awareness.",
      aboutStory:
        "Founded with a commitment to independent thinking and practical execution, Crescent & Co. brings partner-led attention to every mandate. Our practice was established to bridge deep doctrinal mastery with the pace and complexity of modern commerce.",
      aboutPhilosophy:
        "We believe exceptional legal counsel begins with listening closely to our clients' commercial objectives, identifying risk early, and delivering decisive, proportionate solutions.",
      aboutMission:
        "To deliver authoritative, commercially grounded legal representation that protects our clients' interests and enables confident long-term growth.",
      aboutValues: JSON.stringify([
        {
          title: "Discretion & Integrity",
          description:
            "Unwavering adherence to confidentiality, ethical rigour, and conflict-free independent advice.",
        },
        {
          title: "Commercial Acumen",
          description:
            "Legal structures engineered around real-world business timelines, capital efficiency, and operational reality.",
        },
        {
          title: "Precision & Rigour",
          description:
            "Every contract, submission, and advisory opinion reflects thorough preparation and disciplined drafting.",
        },
        {
          title: "Client Partnership",
          description:
            "Responsive senior involvement and transparent communication from initial instruction to resolution.",
        },
      ]),
      aboutApproach:
        "Our matters are structured around lean, partner-supervised teams. Rather than layering routine tasks, we align specialist knowledge directly with the commercial and regulatory dynamics of each transaction or dispute.",
      aboutCommitment:
        "Clients rely on Crescent & Co. for clear timelines, candid risk assessments, and resilient advocacy in boardrooms, negotiations, and courts.",
      aboutStandards:
        "We maintain strict professional governance, continuous legal research, anti-bribery compliance, and rigorous quality review across all deliverables.",
      whyChooseJson: JSON.stringify([
        {
          title: "Partner-Led Execution",
          description:
            "Direct senior counsel involvement on strategy, drafting, and high-stakes negotiations.",
        },
        {
          title: "Cross-Border Readiness",
          description:
            "Structured to support multi-jurisdictional corporate mandates, regulatory filings, and investments.",
        },
        {
          title: "Discretion & Trust",
          description:
            "Built for sensitive corporate governance, executive, and private wealth instructions.",
        },
        {
          title: "Research-Driven Insights",
          description:
            "Proactive monitoring of legislative, judicial, and regulatory shifts affecting our clients.",
        },
      ]),
      careersEyebrow: "Careers",
      careersHeadline: "Culture is everything",
      careersSummary:
        "Our collegial, merit-driven culture rewards intellectual curiosity, initiative, ethical judgment, and collaborative excellence.",
      officesCtaHeadline: "How can we help?",
      officesCtaSummary: "Connect with our legal team or schedule a confidential consultation.",
      footerNotice:
        "All rights reserved. Crescent & Co. Legal Practitioners. Information on this website is for general informational purposes and does not constitute formal legal advice.",
      socialLinksJson: JSON.stringify({
        linkedin: "https://www.linkedin.com",
        instagram: "https://www.instagram.com",
        twitter: "https://x.com",
        youtube: "https://www.youtube.com",
      }),
    },
  });

  // 2. Starter Editable Practice Areas (configurable in Admin Dashboard)
  const practiceAreas = [
    {
      name: "Corporate and Commercial",
      slug: "corporate-and-commercial",
      summary:
        "Advising boards, founders, and institutional investors on governance, structuring, joint ventures, and commercial agreements.",
      overview:
        "Crescent & Co. supports businesses across the full corporate lifecycle—from entity formation and shareholder arrangements to complex commercial contracting, restructurings, and strategic transactions.",
      services: JSON.stringify([
        "Corporate governance and board advisory",
        "Shareholders' agreements and joint ventures",
        "Commercial contracts and supply arrangements",
        "Corporate restructuring and regulatory compliance",
      ]),
      expertise:
        "Our team structures clear, enforceable documentation designed to prevent friction and protect enterprise value across changing market conditions.",
      clientNeeds: JSON.stringify([
        "Structuring multi-party joint ventures and equity investments",
        "Drafting and negotiating high-value commercial agreements",
        "Navigating statutory corporate filings and governance obligations",
      ]),
      displayOrder: 1,
      isPublished: true,
    },
    {
      name: "Real Estate",
      slug: "real-estate",
      summary:
        "Comprehensive counsel on acquisitions, commercial leasing, property development, title due diligence, and real estate finance.",
      overview:
        "We guide developers, institutional landlords, lenders, and private purchasers through complex property transactions, ensuring secure title, clear risk allocation, and timely closing.",
      services: JSON.stringify([
        "Title investigation and property due diligence",
        "Commercial and industrial leasing",
        "Development agreements and construction contracts",
        "Real estate acquisitions, disposals, and security perfection",
      ]),
      expertise:
        "Combining transactional precision with local regulatory familiarity, we help clients mitigate title, zoning, and perfection risks.",
      clientNeeds: JSON.stringify([
        "Conducting thorough title verification prior to capital deployment",
        "Negotiating commercial leases for offices, retail, and logistics assets",
        "Structuring joint development partnerships",
      ]),
      displayOrder: 2,
      isPublished: true,
    },
    {
      name: "Technology and Intellectual Property",
      slug: "technology-and-intellectual-property",
      summary:
        "Protecting intangible assets, software licensing, data privacy compliance, and commercial technology transactions.",
      overview:
        "Crescent & Co. advises technology companies, creative enterprises, and corporate adopters on intellectual property protection, SaaS and licensing frameworks, and evolving data protection regimes.",
      services: JSON.stringify([
        "Trademark, copyright, and brand protection strategy",
        "Technology licensing, SaaS, and IP assignment agreements",
        "Data protection and privacy governance",
        "Media, digital platform, and commercial IP advisory",
      ]),
      expertise:
        "We help innovators commercialise and defend core intellectual property while meeting statutory privacy and regulatory standards.",
      clientNeeds: JSON.stringify([
        "Securing brand and trademark rights across key markets",
        "Drafting enterprise software and IP licensing frameworks",
        "Aligning digital operations with data protection requirements",
      ]),
      displayOrder: 3,
      isPublished: true,
    },
    {
      name: "Dispute Resolution",
      slug: "dispute-resolution",
      summary:
        "Strategic representation in commercial litigation, arbitration, regulatory investigations, and pre-dispute settlement.",
      overview:
        "When commercial or personal interests face dispute, Crescent & Co. delivers calm, decisive advocacy—whether resolving matters quietly prior to filing or representing clients through trial, appeal, or arbitration.",
      services: JSON.stringify([
        "Commercial and contractual litigation",
        "Domestic and cross-border arbitration",
        "Shareholder and partnership disputes",
        "Regulatory enforcement response and settlement strategy",
      ]),
      expertise:
        "We pair rigorous case theory and evidentiary preparation with pragmatic evaluation of commercial outcomes and reputational risk.",
      clientNeeds: JSON.stringify([
        "Protecting contractual rights and enforcing commercial obligations",
        "Resolving shareholder or board deadlocks discreetly",
        "Managing urgent injunctive or interim relief applications",
      ]),
      displayOrder: 4,
      isPublished: true,
    },
  ];

  for (const area of practiceAreas) {
    await prisma.practiceArea.upsert({
      where: { slug: area.slug },
      update: {},
      create: area,
    });
  }

  // 3. Article Categories
  const categories = [
    {
      name: "Articles",
      slug: "articles",
      description: "In-depth legal articles and analytical perspectives from Crescent & Co.",
      displayOrder: 1,
    },
    {
      name: "Legal Updates",
      slug: "legal-updates",
      description: "Timely briefings on legislative, judicial, and regulatory developments.",
      displayOrder: 2,
    },
    {
      name: "Firm News",
      slug: "firm-news",
      description: "Announcements, practice milestones, and firm developments.",
      displayOrder: 3,
    },
    {
      name: "Case Commentary",
      slug: "case-commentary",
      description: "Analysis of landmark judicial decisions and commercial implications.",
      displayOrder: 4,
    },
    {
      name: "Insight Videos",
      slug: "insight-videos",
      description: "Video briefings, interviews, and commentary from Crescent & Co. counsel.",
      displayOrder: 5,
    },
  ];

  for (const cat of categories) {
    await prisma.articleCategory.upsert({
      where: { slug: cat.slug },
      update: {},
      create: cat,
    });
  }

  const firmNewsCat = await prisma.articleCategory.findUnique({ where: { slug: "firm-news" } });
  const legalUpdatesCat = await prisma.articleCategory.findUnique({
    where: { slug: "legal-updates" },
  });
  const articlesCat = await prisma.articleCategory.findUnique({ where: { slug: "articles" } });
  const corpArea = await prisma.practiceArea.findUnique({
    where: { slug: "corporate-and-commercial" },
  });
  const techArea = await prisma.practiceArea.findUnique({
    where: { slug: "technology-and-intellectual-property" },
  });
  const realEstateArea = await prisma.practiceArea.findUnique({
    where: { slug: "real-estate" },
  });

  // 4. Initial Published Publications (editable/deletable from Admin Dashboard)
  const starterArticles = [
    {
      title: "Crescent & Co. Launches Digital Client Briefing & Knowledge Hub",
      slug: "crescent-and-co-launches-digital-client-briefing-hub",
      excerpt:
        "Introducing our dedicated legal insights platform delivering timely commentary on corporate governance, regulatory shifts, and commercial strategy.",
      content:
        "<p>Crescent &amp; Co. has launched its dedicated digital Knowledge Hub to provide corporate leaders, general counsel, and private clients with concise, practical analysis on evolving legal frameworks.</p><h2>Why Timely Legal Intelligence Matters</h2><p>In an environment of rapid regulatory change and cross-border commercial complexity, decision-makers need clarity before committing capital or entering long-term obligations.</p><blockquote>Our editorial mandate is simple: translate complex statutory and judicial developments into clear, actionable guidance.</blockquote><p>Subscribers and visitors can explore briefings across Corporate &amp; Commercial, Real Estate, Technology &amp; IP, and Dispute Resolution, and manage updates directly with our team.</p>",
      articleType: "FIRM_NEWS",
      categoryId: firmNewsCat.id,
      practiceAreaId: corpArea?.id ?? null,
      isPublished: true,
      isFeatured: true,
      publishedAt: new Date("2026-12-01T09:00:00Z"),
      readingTimeMinutes: 3,
      seoTitle: "Crescent & Co. Launches Digital Client Briefing & Knowledge Hub",
      seoDescription:
        "Explore Crescent & Co.'s legal insights platform covering corporate governance, real estate, technology, and dispute resolution.",
    },
    {
      title: "Structuring Shareholder Agreements for Resilient Joint Ventures",
      slug: "structuring-shareholder-agreements-resilient-joint-ventures",
      excerpt:
        "Key governance mechanics, deadlock resolution clauses, and exit protections that safeguard long-term alignment between co-investors.",
      content:
        "<p>Joint ventures frequently begin with strong commercial enthusiasm, yet operational friction often emerges when market assumptions shift or additional capital is required.</p><h2>Core Provisions Worth Getting Right Early</h2><ul><li><strong>Reserved Matters &amp; Veto Thresholds:</strong> Calibrating board and shareholder approvals so minority protections do not paralyse routine operations.</li><li><strong>Deadlock Resolution Mechanics:</strong> Escalation protocols, independent valuation benchmarks, and structured buy-sell mechanisms.</li><li><strong>Transfer &amp; Exit Governance:</strong> Clear pre-emption, tag-along, drag-along, and fair-value pricing formulas.</li></ul><p>Thoughtful drafting at formation prevents costly litigation and preserves enterprise value when strategic priorities diverge.</p>",
      articleType: "ARTICLE",
      categoryId: articlesCat.id,
      practiceAreaId: corpArea?.id ?? null,
      isPublished: true,
      isFeatured: true,
      publishedAt: new Date("2026-11-24T09:00:00Z"),
      readingTimeMinutes: 4,
      seoTitle: "Structuring Shareholder Agreements for Resilient Joint Ventures | Crescent & Co.",
      seoDescription:
        "Practical legal guidance on governance thresholds, deadlock resolution, and exit mechanics in commercial joint ventures.",
    },
    {
      title: "Data Governance & Cross-Border Commercial Contracting: 2026 Checklist",
      slug: "data-governance-cross-border-commercial-contracting-checklist",
      excerpt:
        "Practical compliance checkpoints for technology vendors and enterprise buyers managing cross-border data transfers and IP ownership.",
      content:
        "<p>Enterprise technology agreements increasingly sit at the intersection of intellectual property allocation, cybersecurity warranties, and cross-border data transfer rules.</p><h2>Key Contracting Priorities</h2><p>Legal and procurement teams should verify lawful transfer mechanisms, incident notification timelines, sub-processor transparency, and clear ownership boundaries for custom integrations and derivative analytics.</p><ul><li>Audit data processing addenda against applicable statutory standards.</li><li>Clarify foreground versus background intellectual property rights.</li><li>Align liability caps with realistic operational and regulatory exposure.</li></ul>",
      articleType: "LEGAL_UPDATE",
      categoryId: legalUpdatesCat.id,
      practiceAreaId: techArea?.id ?? null,
      isPublished: true,
      isFeatured: false,
      publishedAt: new Date("2026-11-15T09:00:00Z"),
      readingTimeMinutes: 3,
      seoTitle: "Data Governance & Cross-Border Contracting Checklist | Crescent & Co.",
      seoDescription:
        "Essential legal checkpoints for enterprise technology agreements, IP ownership, and cross-border data governance.",
    },
    {
      title: "Commercial Real Estate Due Diligence: Mitigating Title & Perfection Risks",
      slug: "commercial-real-estate-due-diligence-title-perfection-risks",
      excerpt:
        "A disciplined framework for verifying root of title, encumbrances, zoning compliance, and perfection steps before acquisition closing.",
      content:
        "<p>Real estate acquisitions and project finance transactions depend on unassailable title and timely statutory perfection. Overlooking chain-of-title gaps or unregistered interests can undermine both equity ownership and lender security.</p><h2>Pre-Completion Verification</h2><p>Comprehensive due diligence extends beyond registry searches to physical boundary verification, planning compliance, and confirming all requisite consents and tax clearances prior to funds flow.</p>",
      articleType: "ARTICLE",
      categoryId: articlesCat.id,
      practiceAreaId: realEstateArea?.id ?? null,
      isPublished: true,
      isFeatured: false,
      publishedAt: new Date("2026-11-04T09:00:00Z"),
      readingTimeMinutes: 3,
      seoTitle: "Commercial Real Estate Due Diligence | Crescent & Co.",
      seoDescription:
        "Framework for verifying title, statutory consents, and security perfection in commercial property transactions.",
    },
  ];

  for (const article of starterArticles) {
    await prisma.article.upsert({
      where: { slug: article.slug },
      update: {},
      create: article,
    });
  }

  console.log("Database seeded successfully for Crescent & Co.");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
