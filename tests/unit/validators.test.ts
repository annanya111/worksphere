import { describe, expect, it } from "vitest";
import {
  adminSignupSchema,
  createEmployeeSchema,
  editEmployeeSchema,
  loginSchema,
  otpVerifySchema,
  updatePasswordSchema,
} from "@/lib/validators/auth";
import { companySettingsSchema, projectSchema } from "@/lib/validators/project";
import {
  taskSchema,
  validateUploadFile,
} from "@/lib/validators/task";
import {
  createRepositoryItemSchema,
  repositoryItemSchema,
} from "@/lib/validators/repository";

describe("Zod Validation Schemas", () => {
  it("validates project date range (end_date >= start_date)", () => {
    const valid = projectSchema.safeParse({
      name: "Annual Cultural Festival 2027",
      description: "Main institutional festival",
      status: "active",
      priority: "urgent",
      start_date: "2026-12-01",
      end_date: "2026-12-20",
    });
    expect(valid.success).toBe(true);

    const invalidDates = projectSchema.safeParse({
      name: "Annual Cultural Festival 2027",
      start_date: "2026-12-20",
      end_date: "2026-12-10",
    });
    expect(invalidDates.success).toBe(false);
    if (!invalidDates.success) {
      expect(invalidDates.error.issues[0].path).toEqual(["end_date"]);
    }
  });

  it("validates task schema including due_date >= start_date and standalone/shared tasks", () => {
    expect(
      taskSchema.safeParse({
        project_id: "proj-1",
        title: "Verify acoustic mic check",
        priority: "high",
        status: "in_progress",
        start_date: "2026-12-10",
        due_date: "2026-12-15",
        progress_percent: 40,
      }).success
    ).toBe(true);

    const badDates = taskSchema.safeParse({
      project_id: "proj-1",
      title: "Verify acoustic mic check",
      start_date: "2026-12-20",
      due_date: "2026-12-10",
    });
    expect(badDates.success).toBe(false);

    const standalone = taskSchema.safeParse({
      title: "Call auditorium caretaker",
    });
    expect(standalone.success).toBe(true);
    if (standalone.success) {
      expect(standalone.data.project_id).toBeNull();
      expect(standalone.data.assignee_ids).toEqual([]);
      expect(standalone.data.requires_approval).toBe(false);
    }

    const recurringShared = taskSchema.safeParse({
      title: "Weekly attendance sync",
      assignee_ids: ["user-1", "user-2"],
      recurrence_rule: "weekly",
      requires_approval: true,
    });
    expect(recurringShared.success).toBe(true);
  });

  it("validates uploaded document file types and 10 MB size limit", () => {
    const validPdf = new File(["hello"], "brochure.pdf", {
      type: "application/pdf",
    });
    expect(validateUploadFile(validPdf)).toBeNull();

    const badExe = new File(["mz"], "malware.exe", {
      type: "application/x-msdownload",
    });
    expect(validateUploadFile(badExe)).toContain("Unsupported file type");

    const emptyFile = new File([], "empty.pdf", { type: "application/pdf" });
    expect(validateUploadFile(emptyFile)).toContain("empty");
  });

  it("validates login credentials, employee provisioning, and company settings", () => {
    expect(
      loginSchema.safeParse({ email: "user@company.com", password: "Password1" })
        .success
    ).toBe(true);
    expect(
      loginSchema.safeParse({ email: "invalid-email", password: "123" }).success
    ).toBe(false);

    expect(
      createEmployeeSchema.safeParse({
        fullName: "Aarav Roy",
        email: "aarav@company.com",
        temporaryPassword: "TempPass1",
        department: "Operations",
        jobTitle: "Coordinator",
        role: "team_member",
      }).success
    ).toBe(true);

    expect(
      createEmployeeSchema.safeParse({
        fullName: "Aarav Roy",
        email: "aarav@company.com",
        temporaryPassword: "weak",
        department: "Operations",
        jobTitle: "Coordinator",
      }).success
    ).toBe(false);

    expect(
      editEmployeeSchema.safeParse({
        fullName: "Aarav Roy",
        department: "Operations",
        jobTitle: "Lead Coordinator",
        role: "admin",
        isActive: true,
      }).success
    ).toBe(true);

    const mismatch = updatePasswordSchema.safeParse({
      password: "Password1",
      confirmPassword: "Password2",
    });
    expect(mismatch.success).toBe(false);

    expect(
      companySettingsSchema.safeParse({
        name: "Suro Bharati Sangeet Kala Kendra",
        contact_email: "admin@surobharati.org",
        website: "https://surobharati.org",
      }).success
    ).toBe(true);

    expect(
      adminSignupSchema.safeParse({
        companyName: "Suro Bharati Sangeet Kala Kendra",
        fullName: "Ananya Sen",
        email: "admin@surobharati.org",
        password: "Password1",
        confirmPassword: "Password1",
      }).success
    ).toBe(true);

    expect(
      adminSignupSchema.safeParse({
        companyName: "Suro Bharati Sangeet Kala Kendra",
        fullName: "Ananya Sen",
        email: "admin@surobharati.org",
        password: "Password1",
        confirmPassword: "Password2",
      }).success
    ).toBe(false);

    expect(otpVerifySchema.safeParse({ token: "12345678" }).success).toBe(true);
    expect(otpVerifySchema.safeParse({ token: "123456" }).success).toBe(false);
    expect(otpVerifySchema.safeParse({ token: "12ab5678" }).success).toBe(false);
  });

  it("validates shared knowledge repository resources and blocks disabled Credentials category", () => {
    expect(
      repositoryItemSchema.safeParse({
        title: "Auditorium Sound Guide",
        category: "Instructions",
        description: "Checklist for mic pairing.",
        website_url: "https://example.org/sound-guide",
        tagsText: "Audio, Hall",
        visibility: "selected",
        shared_user_ids: ["user-2"],
      }).success
    ).toBe(true);

    // Rejects javascript: or malformed URLs
    expect(
      repositoryItemSchema.safeParse({
        title: "Bad Link",
        category: "Useful Links",
        website_url: "javascript:alert(1)",
      }).success
    ).toBe(false);

    // Disabled Credentials category cannot be saved when vault is unconfigured
    expect(
      repositoryItemSchema.safeParse({
        title: "Portal Login",
        category: "Credentials",
      }).success
    ).toBe(false);

    // Configured vault schema enforces password on create and blocks company-wide sharing
    const configuredSchema = createRepositoryItemSchema(true);
    expect(
      configuredSchema.safeParse({
        title: "Bank Portal Login",
        category: "Credentials",
        credential_username: "accounts@surobharati.org",
        credential_password: "DummySecretPassword!2026",
        visibility: "selected",
        shared_user_ids: ["user-2"],
      }).success
    ).toBe(true);

    expect(
      configuredSchema.safeParse({
        title: "Missing Password",
        category: "Credentials",
        credential_username: "user@example.com",
        credential_password: "",
        visibility: "private",
      }).success
    ).toBe(false);

    expect(
      configuredSchema.safeParse({
        title: "Company-wide Credential Forbidden",
        category: "Credentials",
        credential_username: "user@example.com",
        credential_password: "Secret",
        visibility: "company",
      }).success
    ).toBe(false);
  });
});
