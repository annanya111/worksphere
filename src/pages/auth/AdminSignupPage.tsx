import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, CheckCircle2, Eye, EyeOff, KeyRound, RefreshCw } from "lucide-react";
import { AuthLayout } from "@/pages/auth/AuthLayout";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Alert } from "@/components/ui/feedback";
import {
  AuthFlowError,
  extractAuthErrorMessage,
  useAuth,
} from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
  adminSignupSchema,
  otpVerifySchema,
  type AdminSignupValues,
  type OtpVerifyValues,
} from "@/lib/validators/auth";

export function AdminSignupPage() {
  const {
    startAdminSignup,
    verifyAdminSignupOtp,
    completePendingAdminWorkspace,
    resendAdminSignupOtp,
    pendingAdminCompanyName,
    isConfigured,
    user,
    activeWorkspace,
  } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = React.useState<"details" | "otp">("details");
  const [pendingDetails, setPendingDetails] = React.useState<{
    email: string;
    companyName: string;
  } | null>(null);
  const [otpVerified, setOtpVerified] = React.useState(false);
  const [completingWorkspace, setCompletingWorkspace] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [showPwd, setShowPwd] = React.useState(false);
  const [resendCooldown, setResendCooldown] = React.useState(0);
  const [resending, setResending] = React.useState(false);
  const autoResumedRef = React.useRef(false);

  React.useEffect(() => {
    if (user && activeWorkspace) {
      navigate("/overview", { replace: true });
    }
  }, [user, activeWorkspace, navigate]);

  React.useEffect(() => {
    if (
      !autoResumedRef.current &&
      !pendingDetails &&
      user?.email &&
      !activeWorkspace &&
      pendingAdminCompanyName
    ) {
      autoResumedRef.current = true;
      setPendingDetails({
        email: user.email,
        companyName: pendingAdminCompanyName,
      });
      setOtpVerified(Boolean(user.email_confirmed_at));
      setStep("otp");
    }
  }, [pendingDetails, user, activeWorkspace, pendingAdminCompanyName]);

  React.useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const detailsForm = useForm<AdminSignupValues>({
    resolver: zodResolver(adminSignupSchema),
    defaultValues: {
      companyName: "",
      fullName: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  const otpForm = useForm<OtpVerifyValues>({
    resolver: zodResolver(otpVerifySchema),
    defaultValues: { token: "" },
  });

  const handleStartSignup = async (values: AdminSignupValues) => {
    setFormError(null);
    try {
      const res = await startAdminSignup(values);
      setPendingDetails({
        email: res.email,
        companyName: values.companyName.trim(),
      });
      setOtpVerified(false);
      setStep("otp");
      setResendCooldown(60);
      toast({
        title: "Verification OTP sent",
        description: `Check ${res.email} for your 8-digit verification code.`,
        variant: "success",
      });
    } catch (err) {
      setFormError(
        extractAuthErrorMessage(err, "Could not initiate company sign up.")
      );
    }
  };

  const isEmailVerifiedForPending =
    otpVerified ||
    Boolean(
      pendingDetails &&
        user?.email_confirmed_at &&
        user.email?.toLowerCase() === pendingDetails.email.toLowerCase()
    );

  const handleCompleteWorkspaceOnly = async (companyNameOverride?: string) => {
    const companyName = companyNameOverride ?? pendingDetails?.companyName;
    if (!companyName) return;
    setFormError(null);
    setCompletingWorkspace(true);
    try {
      await completePendingAdminWorkspace(companyName);
      toast({
        title: "Company workspace created",
        description: `Welcome to ${companyName}.`,
        variant: "success",
      });
      navigate("/overview", { replace: true });
    } catch (err) {
      setFormError(
        extractAuthErrorMessage(
          err,
          "OTP verified, but workspace creation failed. Ensure database migrations have been applied."
        )
      );
    } finally {
      setCompletingWorkspace(false);
    }
  };

  const handleVerifyOtp = async (values: OtpVerifyValues) => {
    if (!pendingDetails) return;
    if (isEmailVerifiedForPending) {
      await handleCompleteWorkspaceOnly(pendingDetails.companyName);
      return;
    }
    setFormError(null);
    try {
      await verifyAdminSignupOtp({
        email: pendingDetails.email,
        token: values.token,
        companyName: pendingDetails.companyName,
      });
      toast({
        title: "Company workspace created",
        description: `Welcome to ${pendingDetails.companyName}.`,
        variant: "success",
      });
      navigate("/overview", { replace: true });
    } catch (err) {
      if (err instanceof AuthFlowError && err.step === "provisioning") {
        setOtpVerified(true);
        setFormError(err.message);
        return;
      }
      setFormError(
        extractAuthErrorMessage(
          err,
          "Invalid or expired 8-digit OTP. Please try again."
        )
      );
    }
  };

  const handleResend = async () => {
    if (!pendingDetails || resendCooldown > 0) return;
    setFormError(null);
    setResending(true);
    try {
      await resendAdminSignupOtp(pendingDetails.email);
      setResendCooldown(60);
      toast({
        title: "New OTP sent",
        description: `Sent a fresh 8-digit code to ${pendingDetails.email}.`,
        variant: "info",
      });
    } catch (err) {
      setFormError(
        extractAuthErrorMessage(err, "Rate limit reached. Wait before retrying.")
      );
    } finally {
      setResending(false);
    }
  };

  if (step === "otp" && pendingDetails) {
    const tokenRegistration = otpForm.register("token");
    return (
      <AuthLayout
        title={isEmailVerifiedForPending ? "Complete workspace setup" : "Verify corporate email"}
        subtitle={
          isEmailVerifiedForPending
            ? `Your email ${pendingDetails.email} is verified. Finish creating ${pendingDetails.companyName}.`
            : `Enter the 8-digit OTP sent to ${pendingDetails.email}.`
        }
      >
        <form
          onSubmit={otpForm.handleSubmit(handleVerifyOtp)}
          className="flex flex-col gap-4"
          noValidate
        >
          {formError && <Alert variant="error">{formError}</Alert>}

          <div className="rounded-xl border border-line bg-ivory-soft p-3 text-xs text-ink">
            {isEmailVerifiedForPending ? (
              <>
                Email verification for <strong>{pendingDetails.email}</strong> succeeded. Click{" "}
                <strong>Complete Workspace Setup</strong> below to retry creating{" "}
                <strong>{pendingDetails.companyName}</strong> without requesting a new OTP.
              </>
            ) : (
              <>
                Your workspace for <strong>{pendingDetails.companyName}</strong> will be created only after OTP verification. Email verification confirms mailbox ownership and never grants access to an existing company.
              </>
            )}
          </div>

          {!isEmailVerifiedForPending && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="signup-otp">8-digit verification code</Label>
              <Input
                id="signup-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                placeholder="12345678"
                className="text-center font-mono text-lg tracking-[0.28em]"
                aria-invalid={Boolean(otpForm.formState.errors.token)}
                {...tokenRegistration}
                onChange={(e) => {
                  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 8);
                  void tokenRegistration.onChange(e);
                }}
              />
              {otpForm.formState.errors.token && (
                <p className="text-xs text-status-overdueInk">
                  {otpForm.formState.errors.token.message}
                </p>
              )}
            </div>
          )}

          {isEmailVerifiedForPending ? (
            <Button
              type="button"
              className="w-full"
              disabled={completingWorkspace}
              onClick={() => void handleCompleteWorkspaceOnly(pendingDetails.companyName)}
            >
              <CheckCircle2 aria-hidden="true" />
              {completingWorkspace
                ? "Creating workspace..."
                : "Complete Workspace Setup"}
            </Button>
          ) : (
            <Button
              type="submit"
              className="w-full"
              disabled={otpForm.formState.isSubmitting}
            >
              <CheckCircle2 aria-hidden="true" />
              {otpForm.formState.isSubmitting
                ? "Verifying & initializing..."
                : "Verify OTP & Create Workspace"}
            </Button>
          )}

          <div className="flex items-center justify-between border-t border-line pt-3 text-xs">
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setOtpVerified(false);
                setStep("details");
              }}
              className="text-ink-secondary hover:text-ink"
            >
              Use a different email
            </button>

            {!isEmailVerifiedForPending && (
              <button
                type="button"
                onClick={() => void handleResend()}
                disabled={resendCooldown > 0 || resending}
                className="inline-flex items-center gap-1 font-medium text-forest hover:underline disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw className="size-3" />
                {resendCooldown > 0
                  ? `Resend OTP in ${resendCooldown}s`
                  : resending
                    ? "Sending..."
                    : "Resend OTP"}
              </button>
            )}
          </div>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Company Admin Sign Up"
      subtitle="Register a new organization and verify your corporate email."
    >
      <form
        onSubmit={detailsForm.handleSubmit(handleStartSignup)}
        className="flex flex-col gap-3.5"
        noValidate
      >
        {formError && <Alert variant="error">{formError}</Alert>}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="admin-signup-company">Company name</Label>
          <Input
            id="admin-signup-company"
            placeholder="e.g., Suro Bharati Sangeet Kala Kendra"
            aria-invalid={Boolean(detailsForm.formState.errors.companyName)}
            {...detailsForm.register("companyName")}
          />
          {detailsForm.formState.errors.companyName && (
            <p className="text-xs text-status-overdueInk">
              {detailsForm.formState.errors.companyName.message}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="admin-signup-name">Administrator full name</Label>
          <Input
            id="admin-signup-name"
            placeholder="e.g., Ananya Sen"
            aria-invalid={Boolean(detailsForm.formState.errors.fullName)}
            {...detailsForm.register("fullName")}
          />
          {detailsForm.formState.errors.fullName && (
            <p className="text-xs text-status-overdueInk">
              {detailsForm.formState.errors.fullName.message}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="admin-signup-email">Official company email</Label>
          <Input
            id="admin-signup-email"
            type="email"
            autoComplete="email"
            placeholder="admin@company.com"
            aria-invalid={Boolean(detailsForm.formState.errors.email)}
            {...detailsForm.register("email")}
          />
          {detailsForm.formState.errors.email && (
            <p className="text-xs text-status-overdueInk">
              {detailsForm.formState.errors.email.message}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="admin-signup-password">Password</Label>
          <div className="relative">
            <Input
              id="admin-signup-password"
              type={showPwd ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Min 8 chars, 1 uppercase, 1 number"
              className="pr-10"
              aria-invalid={Boolean(detailsForm.formState.errors.password)}
              {...detailsForm.register("password")}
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
          {detailsForm.formState.errors.password && (
            <p className="text-xs text-status-overdueInk">
              {detailsForm.formState.errors.password.message}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="admin-signup-confirm">Confirm password</Label>
          <Input
            id="admin-signup-confirm"
            type={showPwd ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Re-enter password"
            aria-invalid={Boolean(detailsForm.formState.errors.confirmPassword)}
            {...detailsForm.register("confirmPassword")}
          />
          {detailsForm.formState.errors.confirmPassword && (
            <p className="text-xs text-status-overdueInk">
              {detailsForm.formState.errors.confirmPassword.message}
            </p>
          )}
        </div>

        <Button
          type="submit"
          className="mt-1 w-full"
          disabled={detailsForm.formState.isSubmitting || !isConfigured}
        >
          {detailsForm.formState.isSubmitting ? (
            <>
              <KeyRound aria-hidden="true" />
              Sending OTP...
            </>
          ) : (
            <>
              <Building2 aria-hidden="true" />
              Sign Up &amp; Send OTP
            </>
          )}
        </Button>

        <div className="border-t border-line pt-4 text-center text-xs text-ink-secondary">
          Already registered your organization?{" "}
          <Link to="/admin/login" className="font-semibold text-forest hover:underline">
            Admin Login
          </Link>
        </div>
      </form>
    </AuthLayout>
  );
}
