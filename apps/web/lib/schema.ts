import { z, type infer as ZodInfer } from "zod";

export const repurposeInputSchema = z
  .object({
    githubUrl: z.string().url().optional(),
    markdown: z.string().min(50).optional(),
    stylePreset: z.enum(["founder", "devrel", "product"]).optional(),
    audience: z.enum(["engineers", "pm", "founders"]).optional(),
    length: z.enum(["short", "medium", "long"]).optional()
  })
  .refine((data: { githubUrl?: string; markdown?: string }) => !!data.githubUrl || !!data.markdown, {
    message: "Either githubUrl or markdown is required"
  });

const LinkedInSlide = z.object({
  text: z.string().min(1),
  image_prompt: z.string().min(1)
});

export const waterfallOutputSchema = z.object({
  linkedin_carousel: z.array(LinkedInSlide).min(1),
  twitter_thread: z.array(z.string().max(280)).min(1),
  newsletter_summary: z.string().min(1)
});

export type RepurposeInput = ZodInfer<typeof repurposeInputSchema>;
export type WaterfallOutput = ZodInfer<typeof waterfallOutputSchema>;
