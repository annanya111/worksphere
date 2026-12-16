import * as React from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Info, LogIn } from "lucide-react";
import { AuthLayout } from "@/pages/auth/AuthLayout";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Alert } from "@/components/ui/feedback";
import { extractAuthErrorMessage, useAuth, type LoginPortal } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { loginSchema, type LoginFormValues } from "@/lib/validators/auth";

interface PortalLoginPageProps {
  portal: LoginPortal;
}

export function PortalLoginPage({ portal }: PortalLoginPageProps) {
  const { signIn, isConfigured, user, activeWorkspace, activeRole } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = React.useState<string | null>(null);
  const [showPassword, setShowPassword] = React.useState(false);

  const isAdminPortal = portal === "admin";

  const from =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ??
    "/overview";

  React.useEffect(() => {
    if (user && activeWorkspace) {
      if (isAdminPortal && activeRole !== "admin") {
        return;
      }
      navigate(from, { replace: true });
    }
  }, [user, activeWorkspace, activeRole, isAdminPortal, from, navigate]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setFormError(null);
    try {
      const result = await signIn(values.email, values.password, portal);
      toast({
        title: result.mustChangePassword
          ? "Temporary password verified — please set a new password"
          : isAdminPortal
            ? "Signed in to Company Admin Portal"
            : "Signed in to WorkSphere",
        variant: "success",
      });
      navigate(from, { replace: true });
    } catch (err) {
      setFormError(
        extractAuthErrorMessage(err, "Unable to sign in. Check your credentials.")
      );
    }
  };

  return (
    <AuthLayout
      title={isAdminPortal ? "Admin Login" : "Employee Login"}
      subtitle={
        isAdminPortal
          ? "Restricted to authorized company administrators."
          : "Sign in to access your company workspace."
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        {formError && <Alert variant="error">{formError}</Alert>}

        {!isAdminPortal && (
          <div className="flex items-center gap-2 rounded-xl border border-line bg-ivory-soft px-3.5 py-2.5 text-xs text-ink">
            <Info className="size-4 shrink-0 text-forest" aria-hidden="true" />
            <span>Accounts are created by your administrator.</span>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="login-email">Company email</Label>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder={isAdminPortal ? "admin@company.com" : "employee@company.com"}
            aria-invalid={Boolean(errors.email)}
            {...register("email")}
          />
          {errors.email && (
            <p className="text-xs text-status-overdueInk">{errors.email.message}</p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="login-password">Password</Label>
            <Link
              to="/reset-password"
              className="text-xs font-medium text-forest-secondary hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              aria-invalid={Boolean(errors.password)}
              className="pr-10"
              {...register("password")}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-secondary hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-secondary"
            >
              {showPassword ? (
                <EyeOff className="size-4" aria-hidden="true" />
              ) : (
                <Eye className="size-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {errors.password && (
            <p className="text-xs text-status-overdueInk">{errors.password.message}</p>
          )}
        </div>

        <Button
          type="submit"
          className="mt-1 w-full"
          disabled={isSubmitting || !isConfigured}
        >
          <LogIn aria-hidden="true" />
          {isSubmitting ? "Signing in..." : "Sign in"}
        </Button>

        {isAdminPortal && (
          <p className="text-center text-xs text-ink-secondary">
            New to WorkSphere?{" "}
            <Link
              to="/admin/signup"
              className="font-semibold text-forest hover:underline"
            >
              Sign Up
            </Link>
          </p>
        )}

        <div className="border-t border-line pt-4 text-center text-xs text-ink-secondary">
          {isAdminPortal ? (
            <>
              Not an administrator?{" "}
              <Link
                to="/employee/login"
                className="font-medium text-forest hover:underline"
              >
                Employee Login
              </Link>
            </>
          ) : (
            <>
              Company administrator?{" "}
              <Link
                to="/admin/login"
                className="font-medium text-forest hover:underline"
              >
                Admin Login
              </Link>
            </>
          )}
        </div>
      </form>
    </AuthLayout>
  );
}
