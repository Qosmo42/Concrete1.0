import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid administrator email."),
  password: z.string().min(6, "Password is required."),
});

export const articleSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters.").max(200),
  slug: z.string().trim().max(220).optional(),
  excerpt: z.string().trim().min(10, "Short description is required.").max(600),
  content: z.string().min(20, "Article content is required."),
  articleType: z.enum([
    "ARTICLE",
    "LEGAL_UPDATE",
    "FIRM_NEWS",
    "REGULATORY",
    "CASE_COMMENTARY",
    "VIDEO_INSIGHT",
  ]),
  featuredImageId: z.string().nullable().optional(),
  videoUrl: z
    .string()
    .trim()
    .refine(
      (val) =>
        val === "" ||
        val.startsWith("/uploads/") ||
        /^https?:\/\/.+/i.test(val),
      "Enter a valid https:// video URL or upload a video file."
    )
    .nullable()
    .optional(),
  categoryId: z.string().min(1, "Select a category."),
  authorId: z.string().nullable().optional(),
  practiceAreaId: z.string().nullable().optional(),
  isPublished: z.boolean().default(false),
  isFeatured: z.boolean().default(false),
  publishedAt: z.string().nullable().optional(),
  seoTitle: z.string().trim().max(160).nullable().optional(),
  seoDescription: z.string().trim().max(320).nullable().optional(),
});

export const lawyerSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required.").max(120),
  slug: z.string().trim().max(150).optional(),
  designation: z.string().trim().min(2, "Designation is required.").max(120),
  bio: z.string().trim().min(10, "Biography is required.").max(8000),
  qualifications: z.array(z.string().trim().min(1)).default([]),
  memberships: z.array(z.string().trim().min(1)).default([]),
  experience: z.string().trim().max(8000).default(""),
  email: z.string().trim().email().nullable().optional().or(z.literal("")),
  phone: z.string().trim().max(40).nullable().optional(),
  location: z.string().trim().max(100).nullable().optional(),
  photoId: z.string().nullable().optional(),
  practiceAreaIds: z.array(z.string()).default([]),
  isPublished: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  displayOrder: z.number().int().min(0).default(0),
});

export const practiceAreaSchema = z.object({
  name: z.string().trim().min(2, "Name is required.").max(120),
  slug: z.string().trim().max(150).optional(),
  summary: z.string().trim().min(10, "Summary is required.").max(500),
  overview: z.string().trim().min(20, "Overview is required.").max(8000),
  services: z.array(z.string().trim().min(1)).default([]),
  expertise: z.string().trim().max(4000).default(""),
  clientNeeds: z.array(z.string().trim().min(1)).default([]),
  displayOrder: z.number().int().min(0).default(0),
  isPublished: z.boolean().default(true),
});

export const contactInquirySchema = z.object({
  name: z.string().trim().min(2, "Please enter your full name.").max(120),
  email: z.string().trim().email("Please enter a valid email address."),
  phone: z.string().trim().max(40).optional(),
  company: z.string().trim().max(120).optional(),
  subject: z.string().trim().min(3, "Please enter a subject.").max(180),
  practiceAreaSlug: z.string().trim().max(120).optional(),
  message: z.string().trim().min(15, "Please share brief details of your enquiry.").max(4000),
  website: z.string().max(0, "Spam detected.").optional(), // honeypot
  formLoadedAt: z.number().optional(),
});

export const newsletterSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required.").max(80),
  lastName: z.string().trim().min(1, "Last name is required.").max(80),
  email: z.string().trim().email("Please enter a valid email address."),
  focusArea: z.string().trim().max(120).optional(),
});

export const websiteSettingsSchema = z.object({
  firmName: z.string().trim().min(2).max(120),
  tagline: z.string().trim().min(3).max(200),
  locationsLabel: z.string().trim().min(2).max(120),
  officesJson: z.string(),
  primaryAddress: z.string().trim().min(5).max(300),
  primaryPhone: z.string().trim().min(5).max(60),
  primaryEmail: z.string().trim().email(),
  officeHours: z.string().trim().min(3).max(160),
  heroHeadline: z.string().trim().min(1).max(100),
  heroAccentWord: z.string().trim().min(1).max(60),
  heroSubheadline: z.string().trim().min(3).max(200),
  heroIntro: z.string().trim().min(10).max(800),
  aboutEyebrow: z.string().trim().min(2).max(60),
  aboutHeadline: z.string().trim().min(3).max(160),
  aboutSummary: z.string().trim().min(10).max(1000),
  aboutStory: z.string().trim().min(10).max(6000),
  aboutPhilosophy: z.string().trim().min(10).max(4000),
  aboutMission: z.string().trim().min(10).max(4000),
  aboutValues: z.string(),
  aboutApproach: z.string().trim().min(10).max(4000),
  aboutCommitment: z.string().trim().min(10).max(4000),
  aboutStandards: z.string().trim().min(10).max(4000),
  whyChooseJson: z.string(),
  careersEyebrow: z.string().trim().min(2).max(60),
  careersHeadline: z.string().trim().min(3).max(160),
  careersSummary: z.string().trim().min(10).max(1000),
  officesCtaHeadline: z.string().trim().min(3).max(160),
  officesCtaSummary: z.string().trim().min(5).max(400),
  footerNotice: z.string().trim().min(5).max(600),
  socialLinksJson: z.string(),
});
