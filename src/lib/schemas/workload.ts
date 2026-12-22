import { z } from "zod";

export const ProviderIdSchema = z.enum([
  "openai",
  "anthropic",
  "google",
  "mistral",
  "deepseek",
  "together",
]);

export type ProviderId = z.infer<typeof ProviderIdSchema>;

export const TaskTypeSchema = z.enum([
  "chat",
  "classification",
  "summarisation",
  "code",
  "rag",
  "agentic",
]);

export type TaskType = z.infer<typeof TaskTypeSchema>;

export const QualityRequirementSchema = z.enum([
  "must_stay_frontier",
  "good_enough",
  "cheapest_that_works",
]);

export type QualityRequirement = z.infer<typeof QualityRequirementSchema>;

export const WorkloadLineSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1, "Workload name is required").max(80),
  provider: ProviderIdSchema,
  modelId: z.string().min(1, "Model is required").max(80),
  monthlyRequests: z.coerce
    .number()
    .finite()
    .int()
    .min(1, "Monthly requests must be at least 1")
    .max(1_000_000_000, "Monthly requests exceeds maximum limit"),
  avgInputTokens: z.coerce
    .number()
    .finite()
    .int()
    .min(1, "Average input tokens must be at least 1")
    .max(2_000_000, "Average input tokens exceeds 2M limit"),
  avgOutputTokens: z.coerce
    .number()
    .finite()
    .int()
    .min(1, "Average output tokens must be at least 1")
    .max(500_000, "Average output tokens exceeds 500k limit"),
  taskType: TaskTypeSchema,
  qualityRequirement: QualityRequirementSchema,
  repeatedPrefixPercent: z.coerce
    .number()
    .finite()
    .min(0)
    .max(100),
  batchEligiblePercent: z.coerce
    .number()
    .finite()
    .min(0)
    .max(100),
});

export type WorkloadLine = z.infer<typeof WorkloadLineSchema>;

export const WorkloadListSchema = z
  .array(WorkloadLineSchema)
  .min(1, "Add at least one workload line")
  .max(20, "Maximum 20 workload lines per audit");

export const ParseWorkloadRequestSchema = z.object({
  description: z
    .string()
    .trim()
    .min(10, "Please enter at least 10 characters describing your LLM workload")
    .max(2000, "Description must be 2,000 characters or fewer"),
});

export const ExtractedWorkloadLineSchema = WorkloadLineSchema.omit({ id: true }).extend({
  inferredFields: z.array(z.string()).default([]),
  confidenceNote: z.string().max(240).optional(),
});

export type ExtractedWorkloadLine = z.infer<typeof ExtractedWorkloadLineSchema>;

export const LLMIntakeOutputSchema = z.object({
  workloads: z.array(ExtractedWorkloadLineSchema).min(1).max(10),
  missingInfoWarnings: z.array(z.string()).default([]),
});

export type LLMIntakeOutput = z.infer<typeof LLMIntakeOutputSchema>;

export const CreateReportRequestSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  workloads: WorkloadListSchema,
});

export const SpendBandSchema = z.enum([
  "under_500",
  "500_to_2500",
  "2500_to_10000",
  "10000_to_50000",
  "over_50000",
]);

export type SpendBand = z.infer<typeof SpendBandSchema>;

export const LeadCaptureRequestSchema = z.object({
  email: z.string().trim().email("Please enter a valid work or personal email"),
  companyName: z.string().trim().max(120).optional().or(z.literal("")),
  role: z.string().trim().max(80).optional().or(z.literal("")),
  monthlySpendBand: SpendBandSchema.optional(),
  wantsMeterlineCall: z.boolean().default(false),
  wantsPriceAlerts: z.boolean().default(false),
  reportSlug: z.string().trim().min(4).max(40).optional(),
  workloads: WorkloadListSchema.optional(),
});

export type LeadCaptureRequest = z.infer<typeof LeadCaptureRequestSchema>;

