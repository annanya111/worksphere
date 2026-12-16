import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, KeyRound, Lock, Save } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { supabase } from "@/lib/supabase";
import { extractErrorMessage } from "@/lib/errors";
import {
  companySettingsSchema,
  workspaceProfileSchema,
  type CompanySettingsValues,
  type WorkspaceProfileValues,
} from "@/lib/validators/project";
import {
  updatePasswordSchema,
  type UpdatePasswordFormValues,
} from "@/lib/validators/auth";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { RoleBadge } from "@/components/ui/status-badges";

export function SettingsPage() {
  const {
    profile,
    user,
    activeWorkspace,
    activeRole,
    updatePassword,
    refreshSessionData,
  } = useAuth();
  const { toast } = useToast();

  const isAdmin = activeRole === "admin";

  const profileForm = useForm<WorkspaceProfileValues>({
    resolver: zodResolver(workspaceProfileSchema),
    defaultValues: {
      full_name: profile?.full_name ?? "",
      department: profile?.department ?? "",
      job_title: profile?.job_title ?? "",
    },
  });

  const companyForm = useForm<CompanySettingsValues>({
    resolver: zodResolver(companySettingsSchema),
    defaultValues: {
      name: activeWorkspace?.name ?? "",
      description: activeWorkspace?.description ?? "",
      contact_email: activeWorkspace?.contact_email ?? "",
      industry: activeWorkspace?.industry ?? "",
      location: activeWorkspace?.location ?? "",
      website: activeWorkspace?.website ?? "",
    },
  });

  const passwordForm = useForm<UpdatePasswordFormValues>({
    resolver: zodResolver(updatePasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  React.useEffect(() => {
    if (!profile) return;
    profileForm.reset({
      full_name: profile.full_name,
      department: profile.department,
      job_title: profile.job_title,
    });
  }, [profile, profileForm]);

  React.useEffect(() => {
    if (!activeWorkspace) return;
    companyForm.reset({
      name: activeWorkspace.name ?? "",
      description: activeWorkspace.description ?? "",
      contact_email: activeWorkspace.contact_email ?? "",
      industry: activeWorkspace.industry ?? "",
      location: activeWorkspace.location ?? "",
      website: activeWorkspace.website ?? "",
    });
  }, [activeWorkspace, companyForm]);

  const onSaveProfile = async (values: WorkspaceProfileValues) => {
    if (!user) return;
    try {
      const { error } = await supabase
        .from("profiles")
        .update(values)
        .eq("id", user.id);
      if (error) throw error;
      await refreshSessionData();
      toast({ title: "Personal profile updated", variant: "success" });
    } catch (err) {
      toast({
        title: "Could not save profile",
        description: extractErrorMessage(err, "Update failed."),
        variant: "error",
      });
    }
  };

  const onSaveCompany = async (values: CompanySettingsValues) => {
    if (!activeWorkspace || !isAdmin) return;
    try {
      const { error } = await supabase
        .from("workspaces")
        .update({
          name: values.name,
          description: values.description,
          contact_email: values.contact_email,
          industry: values.industry,
          location: values.location,
          website: values.website,
        })
        .eq("id", activeWorkspace.id);
      if (error) throw error;
      await refreshSessionData();
      toast({ title: "Company profile updated", variant: "success" });
    } catch (err) {
      toast({
        title: "Could not update company settings",
        description: extractErrorMessage(err, "Admin permission required."),
        variant: "error",
      });
    }
  };

  const onChangePassword = async (values: UpdatePasswordFormValues) => {
    try {
      await updatePassword(values.password);
      passwordForm.reset();
      toast({ title: "Password changed", variant: "success" });
    } catch (err) {
      toast({
        title: "Password change failed",
        description: extractErrorMessage(err, "Try signing in again."),
        variant: "error",
      });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-3xl text-forest">Settings</h1>
        <p className="text-sm text-ink-secondary">
          Manage your personal account settings{isAdmin ? " and company workspace profile" : ""}.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Personal Profile Card */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Personal Profile</CardTitle>
            <CardDescription>
              Saved to your company profile record.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={profileForm.handleSubmit(onSaveProfile)}
              className="flex flex-col gap-4"
              noValidate
            >
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="profile-email">Company email</Label>
                <Input id="profile-email" value={user?.email ?? ""} disabled />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="profile-name">Full name</Label>
                <Input
                  id="profile-name"
                  aria-invalid={Boolean(profileForm.formState.errors.full_name)}
                  {...profileForm.register("full_name")}
                />
                {profileForm.formState.errors.full_name && (
                  <p className="text-xs text-status-overdueInk">
                    {profileForm.formState.errors.full_name.message}
                  </p>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="profile-dept">Department</Label>
                  <Input
                    id="profile-dept"
                    aria-invalid={Boolean(profileForm.formState.errors.department)}
                    {...profileForm.register("department")}
                  />
                  {profileForm.formState.errors.department && (
                    <p className="text-xs text-status-overdueInk">
                      {profileForm.formState.errors.department.message}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="profile-title">Designation</Label>
                  <Input
                    id="profile-title"
                    aria-invalid={Boolean(profileForm.formState.errors.job_title)}
                    {...profileForm.register("job_title")}
                  />
                  {profileForm.formState.errors.job_title && (
                    <p className="text-xs text-status-overdueInk">
                      {profileForm.formState.errors.job_title.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <Button
                  type="submit"
                  disabled={profileForm.formState.isSubmitting}
                >
                  <Save aria-hidden="true" />
                  {profileForm.formState.isSubmitting ? "Saving..." : "Save profile"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Personal Password Change Card */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-forest" aria-hidden="true" />
              Account Security
            </CardTitle>
            <CardDescription>
              Update your WorkSphere sign-in password.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={passwordForm.handleSubmit(onChangePassword)}
              className="flex flex-col gap-4"
              noValidate
            >
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="settings-new-pwd">New password</Label>
                <Input
                  id="settings-new-pwd"
                  type="password"
                  placeholder="Min 8 chars, 1 uppercase, 1 number"
                  aria-invalid={Boolean(passwordForm.formState.errors.password)}
                  {...passwordForm.register("password")}
                />
                {passwordForm.formState.errors.password && (
                  <p className="text-xs text-status-overdueInk">
                    {passwordForm.formState.errors.password.message}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="settings-confirm-pwd">Confirm new password</Label>
                <Input
                  id="settings-confirm-pwd"
                  type="password"
                  placeholder="Re-enter password"
                  aria-invalid={Boolean(passwordForm.formState.errors.confirmPassword)}
                  {...passwordForm.register("confirmPassword")}
                />
                {passwordForm.formState.errors.confirmPassword && (
                  <p className="text-xs text-status-overdueInk">
                    {passwordForm.formState.errors.confirmPassword.message}
                  </p>
                )}
              </div>

              <div className="flex justify-end pt-1">
                <Button
                  type="submit"
                  variant="outline"
                  disabled={passwordForm.formState.isSubmitting}
                >
                  <Save aria-hidden="true" />
                  {passwordForm.formState.isSubmitting
                    ? "Updating..."
                    : "Update password"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Company Profile & Settings Card */}
        <Card className="lg:col-span-12">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="size-4 text-forest" aria-hidden="true" />
                  Organization Profile &amp; Tenant Isolation
                </CardTitle>
                <CardDescription>
                  Multi-tenant company details isolated via PostgreSQL Row Level Security.
                </CardDescription>
              </div>
              {activeRole && <RoleBadge role={activeRole} />}
            </div>
          </CardHeader>
          <CardContent>
            {isAdmin ? (
              <form
                onSubmit={companyForm.handleSubmit(onSaveCompany)}
                className="flex flex-col gap-4"
                noValidate
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="co-name">Company name</Label>
                    <Input
                      id="co-name"
                      aria-invalid={Boolean(companyForm.formState.errors.name)}
                      {...companyForm.register("name")}
                    />
                    {companyForm.formState.errors.name && (
                      <p className="text-xs text-status-overdueInk">
                        {companyForm.formState.errors.name.message}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="co-email">Official contact email</Label>
                    <Input
                      id="co-email"
                      type="email"
                      placeholder="contact@company.com"
                      {...companyForm.register("contact_email")}
                    />
                    {companyForm.formState.errors.contact_email && (
                      <p className="text-xs text-status-overdueInk">
                        {companyForm.formState.errors.contact_email.message}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="co-industry">Industry / Sector</Label>
                    <Input
                      id="co-industry"
                      placeholder="e.g., Cultural Education, Software, Operations"
                      {...companyForm.register("industry")}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="co-location">Location</Label>
                    <Input
                      id="co-location"
                      placeholder="City, Country"
                      {...companyForm.register("location")}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <Label htmlFor="co-website">Website</Label>
                    <Input
                      id="co-website"
                      placeholder="https://company.example"
                      {...companyForm.register("website")}
                    />
                    {companyForm.formState.errors.website && (
                      <p className="text-xs text-status-overdueInk">
                        {companyForm.formState.errors.website.message}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <Label htmlFor="co-desc">Organization description</Label>
                    <Textarea
                      id="co-desc"
                      rows={2}
                      {...companyForm.register("description")}
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="submit"
                    disabled={companyForm.formState.isSubmitting}
                  >
                    <Save aria-hidden="true" />
                    {companyForm.formState.isSubmitting
                      ? "Saving..."
                      : "Save company settings"}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="grid gap-4 rounded-xl border border-line bg-ivory-soft/50 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <p className="text-xs text-ink-secondary">Organization</p>
                  <p className="mt-0.5 font-medium text-forest">
                    {activeWorkspace?.name ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-ink-secondary">Industry</p>
                  <p className="mt-0.5 font-medium text-ink">
                    {activeWorkspace?.industry || "Not specified"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-ink-secondary">Location</p>
                  <p className="mt-0.5 font-medium text-ink">
                    {activeWorkspace?.location || "Not specified"}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs text-ink-secondary">
                  <Lock className="size-3.5 shrink-0" />
                  <span>Only company administrators can edit organization settings.</span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
