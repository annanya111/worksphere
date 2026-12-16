import { z } from "zod";

export const REPOSITORY_CATEGORIES = [
  "Useful Links",
  "Instructions",
  "Business Information",
  "Project Resources",
  "Other",
] as const;

export const ALL_REPOSITORY_CATEGORIES = [
  "Credentials",
  ...REPOSITORY_CATEGORIES,
] as const;

export type RepositoryCategory = (typeof ALL_REPOSITORY_CATEGORIES)[number];

export const REPOSITORY_VISIBILITIES = ["private", "company", "selected"] as const;
export type RepositoryVisibility = (typeof REPOSITORY_VISIBILITIES)[number];

export function createRepositoryItemSchema(vaultConfigured: boolean) {
  return z
    .object({
      title: z
        .string()
        .trim()
        .min(2, "Resource title must be at least 2 characters")
        .max(140, "Title must be 140 characters or fewer"),
      category: z.enum(ALL_REPOSITORY_CATEGORIES, {
        errorMap: () => ({
          message: "Select an active repository category",
        }),
      }),
      description: z
        .string()
        .trim()
        .max(3000, "Description must be under 3000 characters")
        .default(""),
      website_url: z
        .string()
        .trim()
        .refine(
          (val) => {
            if (!val) return true;
            try {
              const parsed = new URL(val);
              return parsed.protocol === "http:" || parsed.protocol === "https:";
            } catch {
              return false;
            }
          },
          { message: "Enter a valid URL starting with http:// or https://" }
        )
        .default(""),
      tagsText: z.string().trim().max(300).default(""),
      project_id: z.string().optional().nullable().default(null),
      visibility: z.enum(REPOSITORY_VISIBILITIES).default("company"),
      shared_user_ids: z.array(z.string()).default([]),
      credential_username: z
        .string()
        .trim()
        .max(320, "Username or email must be 320 characters or fewer")
        .default(""),
      credential_password: z
        .string()
        .max(512, "Password must be 512 characters or fewer")
        .default(""),
      has_existing_secret: z.boolean().default(false),
    })
    .superRefine((val, ctx) => {
      if (val.category === "Credentials") {
        if (!vaultConfigured) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["category"],
            message: "Credentials category is disabled until server-side vault key is configured.",
          });
          return;
        }
        if (!val.has_existing_secret && val.credential_password.length === 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["credential_password"],
            message: "Password is required for a credential entry.",
          });
        }
        if (val.visibility === "company") {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["visibility"],
            message: "Credentials must be scoped to Private or Selected employees.",
          });
        }
      }
    });
}

export const repositoryItemSchema = createRepositoryItemSchema(false);

export type RepositoryItemFormValues = z.infer<typeof repositoryItemSchema>;
