import { z } from "zod";

export const projectSchema = z
  .object({
    name: z.string().trim().min(2, "Project name must be at least 2 characters").max(120),
    description: z.string().trim().max(1500, "Description must be under 1500 characters").default(""),
    status: z.enum(["active", "on_hold", "completed", "archived"]).default("active"),
    priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
    start_date: z.string().optional().nullable(),
    end_date: z.string().optional().nullable(),
    manager_id: z.string().min(1, "Select a valid project manager").optional().nullable(),
    member_ids: z.array(z.string()).default([]),
  })
  .refine(
    (data) => {
      if (!data.start_date || !data.end_date) return true;
      return data.end_date >= data.start_date;
    },
    {
      message: "End date cannot be earlier than start date",
      path: ["end_date"],
    }
  );

export type ProjectFormValues = z.infer<typeof projectSchema>;

export const workspaceProfileSchema = z.object({
  full_name: z.string().trim().min(2, "Full name is required").max(100),
  department: z.string().trim().min(2, "Department is required").max(80),
  job_title: z.string().trim().min(2, "Designation is required").max(80),
});

export type WorkspaceProfileValues = z.infer<typeof workspaceProfileSchema>;

export const companySettingsSchema = z.object({
  name: z.string().trim().min(2, "Company name must be at least 2 characters").max(120),
  description: z.string().trim().max(500).default(""),
  contact_email: z
    .string()
    .trim()
    .email("Enter a valid contact email")
    .or(z.literal(""))
    .default(""),
  industry: z.string().trim().max(100).default(""),
  location: z.string().trim().max(120).default(""),
  website: z
    .string()
    .trim()
    .url("Enter a valid URL including https://")
    .or(z.literal(""))
    .default(""),
});

export type CompanySettingsValues = z.infer<typeof companySettingsSchema>;
