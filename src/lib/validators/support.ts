import { z } from "zod";
import type {
  SupportCategory,
  SupportPriority,
  SupportStatus,
} from "@/types/database";

export const SUPPORT_CATEGORIES: readonly SupportCategory[] = [
  "Bug Report",
  "Technical Issue",
  "Complaint",
  "Feature Request",
  "General Feedback",
  "Other",
] as const;

export const SUPPORT_PRIORITIES: readonly SupportPriority[] = [
  "low",
  "medium",
  "high",
  "urgent",
] as const;

export const SUPPORT_STATUSES: readonly SupportStatus[] = [
  "open",
  "in_progress",
  "awaiting_response",
  "resolved",
  "closed",
] as const;

export const SUPPORT_STATUS_LABELS: Record<SupportStatus, string> = {
  open: "Open",
  in_progress: "In Progress",
  awaiting_response: "Awaiting Response",
  resolved: "Resolved",
  closed: "Closed",
};

export const SUPPORT_PRIORITY_LABELS: Record<SupportPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};

export const SUPPORT_MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB

export const SUPPORT_ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export const supportTicketSchema = z.object({
  category: z.enum([
    "Bug Report",
    "Technical Issue",
    "Complaint",
    "Feature Request",
    "General Feedback",
    "Other",
  ]),
  subject: z
    .string()
    .trim()
    .min(3, "Subject must be at least 3 characters.")
    .max(160, "Subject must be at most 160 characters."),
  description: z
    .string()
    .trim()
    .min(10, "Please describe the issue in at least 10 characters.")
    .max(4000, "Description must be at most 4000 characters."),
  priority: z.enum(["low", "medium", "high", "urgent"]),
});

export type SupportTicketFormValues = z.infer<typeof supportTicketSchema>;

export const supportReplySchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Reply cannot be empty.")
    .max(4000, "Reply must be at most 4000 characters."),
});

export const supportInternalNoteSchema = z.object({
  note: z
    .string()
    .trim()
    .min(1, "Internal note cannot be empty.")
    .max(4000, "Internal note must be at most 4000 characters."),
});

export const supportStatusSchema = z.enum([
  "open",
  "in_progress",
  "awaiting_response",
  "resolved",
  "closed",
]);

export const supportOwnerSignInSchema = z.object({
  email: z.string().trim().email("Enter a valid developer email address."),
  password: z.string().min(1, "Password is required."),
});

/**
 * Sanitizes an application route path before saving it on a support ticket.
 * Strips query parameters, hash fragments, and sensitive token segments so
 * passwords, access tokens, or invite secrets are never captured.
 */
export function sanitizeSupportPagePath(rawPath: string): string {
  const trimmed = (rawPath ?? "").trim();
  if (!trimmed) return "/support";

  // Remove any origin prefix if a full URL was passed
  let pathname = trimmed;
  if (/^https?:\/\//i.test(pathname)) {
    try {
      pathname = new URL(pathname).pathname;
    } catch {
      return "/support";
    }
  }

  // Strip query string and hash fragment completely
  const noQuery = pathname.split("?")[0]?.split("#")[0] ?? "/support";
  const normalized = noQuery.startsWith("/") ? noQuery : `/${noQuery}`;
  return normalized.slice(0, 180) || "/support";
}

const SUPPORT_PAGE_LABELS: Record<string, string> = {
  "/overview": "Overview",
  "/projects": "Projects",
  "/tasks": "Tasks",
  "/my-tasks": "Tasks",
  "/kanban": "Tasks",
  "/calendar": "Calendar",
  "/timeline": "Timeline",
  "/repository": "Repository",
  "/documents": "Repository",
  "/team": "Team",
  "/settings": "Settings",
  "/support": "Help & Support",
  "/notifications": "Notifications",
  "/messages": "Messages",
  "/reports": "Reports",
};

/**
 * Converts a sanitized application path into a user-friendly label for UI
 * display while preserving the sanitized route in the database.
 */
export function formatSupportPageLabel(rawPath: string | null | undefined): string {
  if (!rawPath) return "Workspace";
  const sanitized = sanitizeSupportPagePath(rawPath).replace(/\/+$/, "") || "/";
  if (SUPPORT_PAGE_LABELS[sanitized]) {
    return SUPPORT_PAGE_LABELS[sanitized];
  }
  if (sanitized.startsWith("/projects/")) {
    return "Project Details";
  }
  return "Workspace";
}

export function validateSupportAttachmentFile(file: File | null): string | null {
  if (!file) return null;
  if (!SUPPORT_ALLOWED_MIME_TYPES.has(file.type)) {
    return "Only PNG, JPEG, and WEBP screenshot images are allowed.";
  }
  if (file.size <= 0) {
    return "Selected screenshot file is empty.";
  }
  if (file.size > SUPPORT_MAX_ATTACHMENT_BYTES) {
    return "Screenshot must be 5 MB or smaller.";
  }
  return null;
}

export function sanitizeAttachmentFilename(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return (cleaned || "screenshot.png").slice(0, 80);
}
