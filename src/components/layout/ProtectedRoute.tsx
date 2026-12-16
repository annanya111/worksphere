import * as React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Eye, EyeOff, KeyRound, RefreshCw, ShieldAlert } from "lucide-react";
import { extractAuthErrorMessage, useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { LoadingScreen } from "@/components/branding/LoadingScreen";
import { WorkSphereLogo } from "@/components/branding/WorkSphereLogo";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Alert } from "@/components/ui/feedback";
import {
  updatePasswordSchema,
  type UpdatePasswordFormValues,
} from "@/lib/validators/auth";

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const {
    user,
    activeWorkspace,
    pendingAdminCompanyName,
    mustChangePassword,
    isDeactivated,
    isLoading,
    authError,
    completeFirstLoginPasswordChange,
    completePendingAdminWorkspace,
    refreshSessionData,
    signOut,
  } = useAuth();
  const { toast } = useToast();
  const location = useLocation();
  const [showPwd, setShowPwd] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [resumeCompanyName, setResumeCompanyName] = React.useState(
    pendingAdminCompanyName ?? ""
  );
  const [resumingWorkspace, setResumingWorkspace] = React.useState(false);

  React.useEffect(() => {
    if (pendingAdminCompanyName && !resumeCompanyName) {
      setResumeCompanyName(pendingAdminCompanyName);
    }
  }, [pendingAdminCompanyName, resumeCompanyName]);

  const form = useForm<UpdatePasswordFormValues>({
    resolver: zodResolver(updatePasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (user && !activeWorkspace && !isDeactivated && pendingAdminCompanyName) {
    const handleCompletePending = async (e: React.FormEvent) => {
      e.preventDefault();
      const cleaned = resumeCompanyName.trim();
      if (cleaned.length < 2) {
        setSubmitError("Company name must be at least 2 characters.");
        return;
      }
      setSubmitError(null);
      setResumingWorkspace(true);
      try {
        await completePendingAdminWorkspace(cleaned);
        toast({
          title: "Company workspace created",
          description: `Welcome to ${cleaned}.`,
          variant: "success",
        });
      } catch (err) {
        setSubmitError(
          extractAuthErrorMessage(
            err,
            "Could not create company workspace. Verify database migrations have been applied."
          )
        );
      } finally {
        setResumingWorkspace(false);
      }
    };

    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-ivory px-4 py-10">
        <div className="mb-6">
          <WorkSphereLogo variant="default" />
        </div>
        <Card className="w-full max-w-md border-t-4 border-t-forest">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 flex size-11 items-center justify-center rounded-full bg-ivory-soft text-forest">
              <Building2 className="size-5" aria-hidden="true" />
            </div>
            <CardTitle className="font-display text-2xl text-forest">
              Complete workspace setup
            </CardTitle>
            <CardDescription>
              Your email ({user.email}) is verified. Finish initializing your company workspace to continue.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleCompletePending(e)} className="flex flex-col gap-4" noValidate>
              {(submitError || authError) && (
                <Alert variant="error">{submitError ?? authError}</Alert>
              )}

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="resume-company-name">Company name</Label>
                <Input
                  id="resume-company-name"
                  value={resumeCompanyName}
                  onChange={(e) => setResumeCompanyName(e.target.value)}
                  placeholder="Suro Bharati Sangeet Kala Kendra"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                <Button type="button" variant="ghost" onClick={() => void signOut()}>
                  Sign out
                </Button>
                <Button type="submit" disabled={resumingWorkspace}>
                  {resumingWorkspace ? "Creating workspace..." : "Complete Workspace Setup"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </main>
    );
  }

  if (isDeactivated || !activeWorkspace) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-ivory px-4 py-10">
        <div className="mb-6">
          <WorkSphereLogo variant="default" />
        </div>
        <Card className="w-full max-w-md border-t-4 border-t-status-overdueInk">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 flex size-11 items-center justify-center rounded-full bg-status-overdueBg text-status-overdueInk">
              <ShieldAlert className="size-5" aria-hidden="true" />
            </div>
            <CardTitle className="font-display text-2xl text-forest">
              Organization access unavailable
            </CardTitle>
            <CardDescription>
              {authError ??
                "Your account is either deactivated or not assigned to an active company workspace. Contact your administrator."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap justify-center gap-2">
            {!isDeactivated && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void refreshSessionData()}
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                Retry check
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => void signOut()}>
              Return to sign in
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  if (mustChangePassword) {
    const handleChangePassword = async (values: UpdatePasswordFormValues) => {
      setSubmitError(null);
      try {
        await completeFirstLoginPasswordChange(values.password);
        toast({
          title: "Password updated",
          description: `Welcome to ${activeWorkspace.name}.`,
          variant: "success",
        });
      } catch (err) {
        setSubmitError(
          extractAuthErrorMessage(err, "Could not update password.")
        );
      }
    };

    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-ivory px-4 py-10">
        <div className="mb-6">
          <WorkSphereLogo variant="default" />
        </div>
        <Card className="w-full max-w-md border-t-4 border-t-gold">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 flex size-11 items-center justify-center rounded-full bg-gold-soft text-gold-ink">
              <KeyRound className="size-5" aria-hidden="true" />
            </div>
            <CardTitle className="font-display text-2xl text-forest">
              Change temporary password
            </CardTitle>
            <CardDescription>
              Your administrator issued a temporary password for{" "}
              <span className="font-medium text-ink">{activeWorkspace.name}</span>. Set a personal password to continue.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={form.handleSubmit(handleChangePassword)}
              className="flex flex-col gap-4"
              noValidate
            >
              {submitError && <Alert variant="error">{submitError}</Alert>}

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="first-new-pwd">New password</Label>
                <div className="relative">
                  <Input
                    id="first-new-pwd"
                    type={showPwd ? "text" : "password"}
                    placeholder="Min 8 chars, 1 uppercase, 1 number"
                    className="pr-10"
                    aria-invalid={Boolean(form.formState.errors.password)}
                    {...form.register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    aria-label={showPwd ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-secondary hover:text-ink"
                  >
                    {showPwd ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                {form.formState.errors.password && (
                  <p className="text-xs text-status-overdueInk">
                    {form.formState.errors.password.message}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="first-confirm-pwd">Confirm new password</Label>
                <Input
                  id="first-confirm-pwd"
                  type={showPwd ? "text" : "password"}
                  placeholder="Re-enter password"
                  aria-invalid={Boolean(form.formState.errors.confirmPassword)}
                  {...form.register("confirmPassword")}
                />
                {form.formState.errors.confirmPassword && (
                  <p className="text-xs text-status-overdueInk">
                    {form.formState.errors.confirmPassword.message}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                <Button type="button" variant="ghost" onClick={() => void signOut()}>
                  Sign out
                </Button>
                <Button type="submit" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting ? "Updating..." : "Save & continue"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </main>
    );
  }

  return <>{children}</>;
}
