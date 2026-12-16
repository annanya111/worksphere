import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound, Mail } from "lucide-react";
import { AuthLayout } from "@/pages/auth/AuthLayout";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Alert } from "@/components/ui/feedback";
import { extractAuthErrorMessage, useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { supabase } from "@/lib/supabase";
import {
  resetRequestSchema,
  updatePasswordSchema,
  type ResetRequestFormValues,
  type UpdatePasswordFormValues,
} from "@/lib/validators/auth";

export function ResetPasswordPage() {
  const { requestPasswordReset, updatePassword, isConfigured } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [isRecoveryMode, setIsRecoveryMode] = React.useState(false);
  const [sentEmail, setSentEmail] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    const hash = window.location.hash;
    if (hash.includes("type=recovery")) {
      setIsRecoveryMode(true);
    }
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setIsRecoveryMode(true);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  const requestForm = useForm<ResetRequestFormValues>({
    resolver: zodResolver(resetRequestSchema),
    defaultValues: { email: "" },
  });

  const updateForm = useForm<UpdatePasswordFormValues>({
    resolver: zodResolver(updatePasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const handleRequest = async (values: ResetRequestFormValues) => {
    setErrorMsg(null);
    try {
      await requestPasswordReset(values.email);
      setSentEmail(values.email);
      toast({ title: "Reset instructions sent", variant: "success" });
    } catch (err) {
      setErrorMsg(
        extractAuthErrorMessage(err, "Could not send reset email.")
      );
    }
  };

  const handleUpdate = async (values: UpdatePasswordFormValues) => {
    setErrorMsg(null);
    try {
      await updatePassword(values.password);
      toast({ title: "Password updated", variant: "success" });
      navigate("/overview", { replace: true });
    } catch (err) {
      setErrorMsg(
        extractAuthErrorMessage(err, "Could not update password.")
      );
    }
  };

  if (isRecoveryMode) {
    return (
      <AuthLayout
        title="Set a new password"
        subtitle="Choose a strong password to regain access to WorkSphere."
      >
        <form
          onSubmit={updateForm.handleSubmit(handleUpdate)}
          className="flex flex-col gap-4"
          noValidate
        >
          {errorMsg && <Alert variant="error">{errorMsg}</Alert>}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-password">New password</Label>
            <Input
              id="new-password"
              type="password"
              aria-invalid={Boolean(updateForm.formState.errors.password)}
              {...updateForm.register("password")}
            />
            {updateForm.formState.errors.password && (
              <p className="text-xs text-status-overdueInk">
                {updateForm.formState.errors.password.message}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="confirm-new-password">Confirm new password</Label>
            <Input
              id="confirm-new-password"
              type="password"
              aria-invalid={Boolean(updateForm.formState.errors.confirmPassword)}
              {...updateForm.register("confirmPassword")}
            />
            {updateForm.formState.errors.confirmPassword && (
              <p className="text-xs text-status-overdueInk">
                {updateForm.formState.errors.confirmPassword.message}
              </p>
            )}
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={updateForm.formState.isSubmitting || !isConfigured}
          >
            <KeyRound aria-hidden="true" />
            {updateForm.formState.isSubmitting ? "Updating..." : "Update password"}
          </Button>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your account email and we will send a recovery link."
    >
      {sentEmail ? (
        <div className="flex flex-col gap-4">
          <Alert variant="success">
            <p className="leading-relaxed">
              If an account exists for{" "}
              <strong className="font-semibold break-all">{sentEmail}</strong>, a
              password reset link has been dispatched.
            </p>
          </Alert>
          <Button asChild variant="outline" className="w-full">
            <Link to="/login">Back to Sign in</Link>
          </Button>
        </div>
      ) : (
        <form
          onSubmit={requestForm.handleSubmit(handleRequest)}
          className="flex flex-col gap-4"
          noValidate
        >
          {errorMsg && <Alert variant="error">{errorMsg}</Alert>}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="reset-email">Email address</Label>
            <Input
              id="reset-email"
              type="email"
              placeholder="name@surobharati.org"
              aria-invalid={Boolean(requestForm.formState.errors.email)}
              {...requestForm.register("email")}
            />
            {requestForm.formState.errors.email && (
              <p className="text-xs text-status-overdueInk">
                {requestForm.formState.errors.email.message}
              </p>
            )}
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={requestForm.formState.isSubmitting || !isConfigured}
          >
            <Mail aria-hidden="true" />
            {requestForm.formState.isSubmitting ? "Sending link..." : "Send reset link"}
          </Button>

          <p className="text-center text-sm text-ink-secondary">
            Remembered your password?{" "}
            <Link to="/login" className="font-medium text-forest hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}
