import { cache } from "react";
import { prisma } from "./prisma";
import { parseJsonArray, parseJsonObject } from "./utils";

export const getWebsiteSettings = cache(async () => {
  let settings = await prisma.websiteSettings.findUnique({
    where: { id: "default" },
  });

  if (!settings) {
    settings = await prisma.websiteSettings.create({
      data: {
        id: "default",
        firmName: "CRESCENT & CO.",
        tagline: "Complex Legal Challenges Understood.",
        locationsLabel: "Lagos | Abuja | London",
        officesJson: "[]",
        primaryAddress: "Crescent Chambers, Victoria Island, Lagos",
        primaryPhone: "+234 (0) 1 000 0000",
        primaryEmail: "enquiries@crescentandco.law",
        officeHours: "Monday – Friday: 8:30 AM – 6:00 PM",
        heroHeadline: "A fresh",
        heroAccentWord: "perspective.",
        heroSubheadline: "Complex Legal Challenges Understood.",
        heroIntro:
          "Crescent & Co. advises corporations, institutions, and private clients on consequential transactions and complex disputes.",
        aboutEyebrow: "About Us",
        aboutHeadline: "Strategic counsel built on clarity and discretion",
        aboutSummary:
          "Crescent & Co. is a modern law firm combining rigorous legal analysis with sharp commercial awareness.",
        aboutStory:
          "Founded with a commitment to independent thinking and practical execution, Crescent & Co. brings partner-led attention to every mandate.",
        aboutPhilosophy:
          "We believe exceptional legal counsel begins with listening closely to our clients' commercial objectives.",
        aboutMission:
          "To deliver authoritative, commercially grounded legal representation that protects our clients' interests.",
        aboutValues: "[]",
        aboutApproach:
          "Our matters are structured around lean, partner-supervised teams aligned with each mandate.",
        aboutCommitment:
          "Clients rely on Crescent & Co. for clear timelines, candid risk assessments, and resilient advocacy.",
        aboutStandards:
          "We maintain strict professional governance, anti-bribery compliance, and rigorous quality review.",
        whyChooseJson: "[]",
        careersEyebrow: "Careers",
        careersHeadline: "Culture is everything",
        careersSummary:
          "Our merit-driven culture rewards intellectual curiosity, initiative, and collaborative excellence.",
        officesCtaHeadline: "How can we help?",
        officesCtaSummary: "Connect with our legal team or schedule a confidential consultation.",
        footerNotice: "All rights reserved. Crescent & Co. Legal Practitioners.",
        socialLinksJson: "{}",
      },
    });
  }

  return {
    ...settings,
    offices: parseJsonArray(settings.officesJson, []),
    values: parseJsonArray(settings.aboutValues, []),
    whyChoose: parseJsonArray(settings.whyChooseJson, []),
    socialLinks: parseJsonObject(settings.socialLinksJson, {}),
  };
});

export const getPublishedPracticeAreas = cache(async () => {
  const rows = await prisma.practiceArea.findMany({
    where: { isPublished: true },
    orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
  });

  return rows.map((row) => ({
    ...row,
    servicesList: parseJsonArray(row.services, []),
    clientNeedsList: parseJsonArray(row.clientNeeds, []),
  }));
});

export const getPublishedLawyers = cache(async () => {
  const rows = await prisma.lawyer.findMany({
    where: { isPublished: true },
    orderBy: [{ displayOrder: "asc" }, { fullName: "asc" }],
    include: {
      photo: true,
      practiceAreas: {
        include: {
          practiceArea: {
            select: { id: true, name: true, slug: true, isPublished: true },
          },
        },
      },
    },
  });

  return rows.map((row) => ({
    ...row,
    qualificationsList: parseJsonArray(row.qualifications, []),
    membershipsList: parseJsonArray(row.memberships, []),
    practiceAreaList: row.practiceAreas
      .map((lp) => lp.practiceArea)
      .filter((pa) => pa.isPublished),
  }));
});

export const getMediaSlots = cache(async () => {
  const slotted = await prisma.media.findMany({
    where: { slot: { not: null } },
  });
  const map = {};
  for (const item of slotted) {
    if (item.slot) {
      map[item.slot] = {
        id: item.id,
        url: item.url,
        altText: item.altText || "Crescent & Co.",
        caption: item.caption,
      };
    }
  }
  return map;
});

export const getArticleCategories = cache(async () => {
  return prisma.articleCategory.findMany({
    orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
  });
});

export async function getPublishedArticles(options) {
  const where = {
    isPublished: true,
  };

  if (options?.categorySlug) {
    where.category = { slug: options.categorySlug };
  }

  if (options?.articleType) {
    where.articleType = options.articleType;
  }

  if (options?.practiceAreaId) {
    where.practiceAreaId = options.practiceAreaId;
  }

  if (options?.query && options.query.trim()) {
    const q = options.query.trim();
    where.OR = [
      { title: { contains: q } },
      { excerpt: { contains: q } },
      { content: { contains: q } },
    ];
  }

  const [items, total] = await Promise.all([
    prisma.article.findMany({
      where,
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: options?.take,
      skip: options?.skip,
      include: {
        category: true,
        featuredImage: true,
        practiceArea: { select: { id: true, name: true, slug: true } },
        author: {
          select: {
            id: true,
            fullName: true,
            slug: true,
            designation: true,
            isPublished: true,
            photo: true,
          },
        },
      },
    }),
    prisma.article.count({ where }),
  ]);

  return { items, total };
}
