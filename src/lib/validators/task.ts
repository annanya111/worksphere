import { z } from "zod";

export const taskSchema = z
  .object({
    project_id: z.string().optional().nullable().default(null),
    title: z.string().trim().min(2, "Task title must be at least 2 characters").max(160),
    description: z.string().trim().max(2500).default(""),
    status: z.enum(["todo", "in_progress", "under_review", "completed"]).default("todo"),
    priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
    start_date: z.string().optional().nullable(),
    due_date: z.string().optional().nullable(),
    assignee_id: z.string().optional().nullable(),
    assignee_ids: z.array(z.string()).default([]),
    reviewer_id: z.string().optional().nullable(),
    progress_percent: z.coerce.number().int().min(0).max(100).default(0),
    labelsText: z.string().trim().max(200).default(""),
    requires_approval: z.boolean().default(false),
    is_personal: z.boolean().default(false),
    recurrence_rule: z.enum(["daily", "weekly", "monthly"]).nullable().optional(),
    personal_notes: z.string().max(2000).default(""),
  })
  .refine(
    (data) => {
      if (!data.start_date || !data.due_date) return true;
      return data.due_date >= data.start_date;
    },
    {
      message: "Due date cannot be earlier than start date",
      path: ["due_date"],
    }
  );

export type TaskFormValues = z.infer<typeof taskSchema>;

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_DOCUMENT_MIMES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/png",
  "image/jpeg",
] as const;

export function validateUploadFile(file: File): string | null {
  if (file.size <= 0) {
    return "File appears to be empty.";
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    return "File exceeds the 10 MB upload limit.";
  }
  if (!ALLOWED_DOCUMENT_MIMES.includes(file.type as (typeof ALLOWED_DOCUMENT_MIMES)[number])) {
    return "Unsupported file type. Upload PDF, DOCX, XLSX, PNG, or JPG files.";
  }
  return null;
}

export const documentRenameSchema = z.object({
  name: z.string().trim().min(1, "Document name is required").max(160),
  category: z.enum([
    "General",
    "Planning",
    "Event",
    "Finance",
    "Academic",
    "Design",
    "Report",
  ]),
});

export type DocumentRenameValues = z.infer<typeof documentRenameSchema>;

export const progressUpdateSchema = z.object({
  summary: z.string().trim().min(3, "Provide a concise progress update").max(1000),
  percent_complete: z.coerce.number().int().min(0).max(100),
});

export type ProgressUpdateValues = z.infer<typeof progressUpdateSchema>;
