import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid company email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .regex(/[A-Z]/, "Include at least one uppercase letter")
  .regex(/[0-9]/, "Include at least one number");

export const resetRequestSchema = z.object({
  email: z.string().trim().email("Enter a valid company email address"),
});

export type ResetRequestFormValues = z.infer<typeof resetRequestSchema>;

export const updatePasswordSchema = z
  .object({
    password: strongPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type UpdatePasswordFormValues = z.infer<typeof updatePasswordSchema>;

export const createEmployeeSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(100),
  email: z.string().trim().email("Enter a valid company email address"),
  temporaryPassword: strongPasswordSchema,
  department: z.string().trim().min(2, "Department is required").max(80),
  jobTitle: z.string().trim().min(2, "Designation is required").max(80),
  role: z.enum(["team_member", "project_manager", "admin", "viewer"]).default("team_member"),
});

export type CreateEmployeeValues = z.infer<typeof createEmployeeSchema>;

export const editEmployeeSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(100),
  department: z.string().trim().min(2, "Department is required").max(80),
  jobTitle: z.string().trim().min(2, "Designation is required").max(80),
  role: z.enum(["team_member", "project_manager", "admin", "viewer"]),
  isActive: z.boolean(),
});

export type EditEmployeeValues = z.infer<typeof editEmployeeSchema>;

export const resetEmployeePasswordSchema = z.object({
  temporaryPassword: strongPasswordSchema,
});

export type ResetEmployeePasswordValues = z.infer<typeof resetEmployeePasswordSchema>;

export const adminSignupSchema = z
  .object({
    companyName: z
      .string()
      .trim()
      .min(2, "Company name must be at least 2 characters")
      .max(120),
    fullName: z
      .string()
      .trim()
      .min(2, "Administrator full name is required")
      .max(100),
    email: z.string().trim().email("Enter a valid official company email"),
    password: strongPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type AdminSignupValues = z.infer<typeof adminSignupSchema>;

export const otpVerifySchema = z.object({
  token: z
    .string()
    .trim()
    .regex(/^\d{8}$/, "Enter the 8-digit verification code sent to your email"),
});

export type OtpVerifyValues = z.infer<typeof otpVerifySchema>;
