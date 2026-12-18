import { describe, expect, it } from "vitest";
import {
  SUPPORT_CATEGORIES,
  SUPPORT_MAX_ATTACHMENT_BYTES,
  SUPPORT_PRIORITIES,
  SUPPORT_STATUSES,
  formatSupportPageLabel,
  sanitizeAttachmentFilename,
  sanitizeSupportPagePath,
  supportInternalNoteSchema,
  supportReplySchema,
  supportTicketSchema,
  validateSupportAttachmentFile,
} from "@/lib/validators/support";

describe("support validators and sanitization", () => {
  it("exposes expected categories, priorities, and statuses", () => {
    expect(SUPPORT_CATEGORIES).toEqual([
      "Bug Report",
      "Technical Issue",
      "Complaint",
      "Feature Request",
      "General Feedback",
      "Other",
    ]);
    expect(SUPPORT_PRIORITIES).toEqual(["low", "medium", "high", "urgent"]);
    expect(SUPPORT_STATUSES).toEqual([
      "open",
      "in_progress",
      "awaiting_response",
      "resolved",
      "closed",
    ]);
  });

  it("strips query parameters, hash fragments, and origins from currentPage", () => {
    expect(sanitizeSupportPagePath("/tasks?token=secret123#hash")).toBe("/tasks");
    expect(
      sanitizeSupportPagePath(
        "https://useworksphere.vercel.app/projects/123?access_token=abc#frag"
      )
    ).toBe("/projects/123");
    expect(sanitizeSupportPagePath("")).toBe("/support");
    expect(sanitizeSupportPagePath("projects/abc")).toBe("/projects/abc");
  });

  it("formats sanitized routes into friendly employee-facing page names", () => {
    expect(formatSupportPageLabel("/overview")).toBe("Overview");
    expect(formatSupportPageLabel("/projects")).toBe("Projects");
    expect(formatSupportPageLabel("/projects/abc-123")).toBe("Project Details");
    expect(formatSupportPageLabel("/tasks?tab=mine")).toBe("Tasks");
    expect(formatSupportPageLabel("/calendar")).toBe("Calendar");
    expect(formatSupportPageLabel("/repository")).toBe("Repository");
    expect(formatSupportPageLabel("/team")).toBe("Team");
    expect(formatSupportPageLabel("/settings")).toBe("Settings");
    expect(formatSupportPageLabel("/unknown/route")).toBe("Workspace");
  });

  it("validates support ticket payloads strictly", () => {
    const valid = supportTicketSchema.safeParse({
      category: "Bug Report",
      priority: "high",
      subject: "Kanban drag fails on mobile",
      description: "Moving a card between columns on iOS Safari shows an error.",
    });
    expect(valid.success).toBe(true);

    const shortSubject = supportTicketSchema.safeParse({
      category: "Complaint",
      priority: "urgent",
      subject: "Hi",
      description: "Valid detailed description for the support team.",
    });
    expect(shortSubject.success).toBe(false);

    const shortDesc = supportTicketSchema.safeParse({
      category: "Other",
      priority: "low",
      subject: "Valid subject",
      description: "Too short",
    });
    expect(shortDesc.success).toBe(false);
  });

  it("validates replies and internal notes", () => {
    expect(supportReplySchema.safeParse({ message: "   " }).success).toBe(false);
    expect(
      supportReplySchema.safeParse({ message: "We deployed a fix." }).success
    ).toBe(true);

    expect(supportInternalNoteSchema.safeParse({ note: "" }).success).toBe(
      false
    );
    expect(
      supportInternalNoteSchema.safeParse({ note: "Reproduced on Safari 18." })
        .success
    ).toBe(true);
  });

  it("validates attachment mime types and 5 MB limit", () => {
    const validPng = new File([new Uint8Array(1024)], "screen.png", {
      type: "image/png",
    });
    expect(validateSupportAttachmentFile(validPng)).toBeNull();

    const invalidPdf = new File([new Uint8Array(1024)], "doc.pdf", {
      type: "application/pdf",
    });
    expect(validateSupportAttachmentFile(invalidPdf)).toMatch(/PNG, JPEG, and WEBP/i);

    const emptyPng = new File([], "empty.png", { type: "image/png" });
    expect(validateSupportAttachmentFile(emptyPng)).toMatch(/empty/i);

    const hugeFile = {
      type: "image/jpeg",
      size: SUPPORT_MAX_ATTACHMENT_BYTES + 1,
    } as File;
    expect(validateSupportAttachmentFile(hugeFile)).toMatch(/5 MB/i);
  });

  it("sanitizes uploaded attachment filenames", () => {
    expect(sanitizeAttachmentFilename("my screenshot (1)#secret?.png")).toBe(
      "my_screenshot_1_secret_.png"
    );
    expect(sanitizeAttachmentFilename("___")).toBe("screenshot.png");
  });
});
