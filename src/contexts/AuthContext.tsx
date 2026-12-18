import * as React from "react";
import type { Session, User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import type { Profile, Workspace, WorkspaceRole } from "@/types/database";

const ACTIVE_WORKSPACE_KEY = "worksphere_active_workspace_id";

export interface WorkspaceMembership {
  id: string;
  workspace: Workspace;
  role: WorkspaceRole;
  is_active: boolean;
}

export type LoginPortal = "admin" | "employee";

export class AuthFlowError extends Error {
  step: "otp" | "provisioning" | "auth";
  constructor(step: "otp" | "provisioning" | "auth", message: string) {
    super(message);
    this.name = "AuthFlowError";
    this.step = step;
  }
}

export function extractAuthErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === "object") {
    const rec = err as Record<string, unknown>;
    if (typeof rec.message === "string" && rec.message.trim()) {
      return rec.message;
    }
    if (typeof rec.error_description === "string" && rec.error_description.trim()) {
      return rec.error_description;
    }
  }
  return fallback;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  memberships: WorkspaceMembership[];
  activeWorkspace: Workspace | null;
  activeRole: WorkspaceRole | null;
  pendingAdminCompanyName: string | null;
  mustChangePassword: boolean;
  isDeactivated: boolean;
  isLoading: boolean;
  authError: string | null;
  isConfigured: boolean;
  signIn: (
    email: string,
    password: string,
    portal?: LoginPortal
  ) => Promise<{ mustChangePassword: boolean; role: WorkspaceRole }>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  completeFirstLoginPasswordChange: (newPassword: string) => Promise<void>;
  startAdminSignup: (params: {
    companyName: string;
    fullName: string;
    email: string;
    password: string;
  }) => Promise<{ email: string }>;
  verifyAdminSignupOtp: (params: {
    email: string;
    token: string;
    companyName: string;
  }) => Promise<void>;
  completePendingAdminWorkspace: (companyName: string) => Promise<void>;
  resendAdminSignupOtp: (email: string) => Promise<void>;
  switchWorkspace: (workspaceId: string) => void;
  refreshSessionData: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | undefined>(undefined);

async function fetchUserIdentity(userId: string): Promise<{
  profile: Profile | null;
  memberships: WorkspaceMembership[];
}> {
  const [profileRes, membershipRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
    supabase
      .from("workspace_members")
      .select("id, role, is_active, workspace:workspaces(*)")
      .eq("user_id", userId)
      .eq("is_active", true),
  ]);

  if (profileRes.error) throw profileRes.error;
  if (membershipRes.error) throw membershipRes.error;

  const profile = (profileRes.data as Profile | null) ?? null;
  const memberships: WorkspaceMembership[] = (membershipRes.data ?? [])
    .filter((row: Record<string, unknown>) => Boolean(row.workspace) && row.is_active !== false)
    .map((row: Record<string, unknown>) => ({
      id: row.id as string,
      role: row.role as WorkspaceRole,
      is_active: Boolean(row.is_active),
      workspace: row.workspace as Workspace,
    }));

  return { profile, memberships };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<Session | null>(null);
  const [user, setUser] = React.useState<User | null>(null);
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const [memberships, setMemberships] = React.useState<WorkspaceMembership[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = React.useState<string | null>(
    () => window.localStorage.getItem(ACTIVE_WORKSPACE_KEY)
  );
  const [isLoading, setIsLoading] = React.useState<boolean>(isSupabaseConfigured);
  const [authError, setAuthError] = React.useState<string | null>(null);
  const [isDeactivated, setIsDeactivated] = React.useState<boolean>(false);

  const loadUserContext = React.useCallback(async (currentUser: User | null) => {
    if (!currentUser || !isSupabaseConfigured) {
      setProfile(null);
      setMemberships([]);
      setIsDeactivated(false);
      setIsLoading(false);
      return;
    }

    try {
      setAuthError(null);
      const { profile: loadedProfile, memberships: loadedMemberships } =
        await fetchUserIdentity(currentUser.id);

      if (loadedProfile && !loadedProfile.is_active) {
        setIsDeactivated(true);
        setProfile(loadedProfile);
        setMemberships([]);
        setAuthError(
          "Your organization access is deactivated or unavailable. Contact your company administrator."
        );
        await supabase.auth.signOut();
        setSession(null);
        setUser(null);
        window.localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
        return;
      }

      if (loadedMemberships.length === 0) {
        const pendingCompany = currentUser.user_metadata?.pending_company_name;
        const isConfirmedAdminPending =
          Boolean(currentUser.email_confirmed_at) &&
          typeof pendingCompany === "string" &&
          pendingCompany.trim().length >= 2;

        if (isConfirmedAdminPending) {
          // Confirmed via OTP and awaiting atomic complete_admin_signup_workspace RPC
          setIsDeactivated(false);
          setProfile(loadedProfile);
          setMemberships([]);
          return;
        }

        const { data: ownerRow } = await supabase
          .from("platform_owners")
          .select("user_id")
          .eq("user_id", currentUser.id)
          .eq("is_active", true)
          .maybeSingle();

        if (ownerRow?.user_id) {
          // Dedicated Platform Owner session (authorized exclusively for /developer/support)
          setIsDeactivated(false);
          setProfile(loadedProfile);
          setMemberships([]);
          return;
        }
        setIsDeactivated(true);
        setProfile(loadedProfile);
        setMemberships([]);
        setAuthError(
          "Your organization access is deactivated or not assigned. Contact your company administrator."
        );
        await supabase.auth.signOut();
        setSession(null);
        setUser(null);
        window.localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
        return;
      }

      setIsDeactivated(false);
      setProfile(loadedProfile);
      setMemberships(loadedMemberships);

      setActiveWorkspaceId((prev) => {
        const stillValid = loadedMemberships.some((m) => m.workspace.id === prev);
        const nextId = stillValid
          ? prev
          : loadedMemberships[0]?.workspace.id ?? null;
        if (nextId) {
          window.localStorage.setItem(ACTIVE_WORKSPACE_KEY, nextId);
        } else {
          window.localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
        }
        return nextId;
      });
    } catch (err) {
      const message = extractAuthErrorMessage(
        err,
        "Database provisioning or schema lookup failed. Ensure Supabase migrations are applied."
      );
      setIsDeactivated(false);
      setAuthError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!isSupabaseConfigured) {
      setIsLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) {
        setAuthError(error.message);
        setIsLoading(false);
        return;
      }
      setSession(data.session);
      setUser(data.session?.user ?? null);
      void loadUserContext(data.session?.user ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      void loadUserContext(nextSession?.user ?? null);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadUserContext]);

  const activeMembership = React.useMemo(
    () =>
      memberships.find((m) => m.workspace.id === activeWorkspaceId) ??
      memberships[0] ??
      null,
    [memberships, activeWorkspaceId]
  );

  const switchWorkspace = React.useCallback((workspaceId: string) => {
    setActiveWorkspaceId(workspaceId);
    window.localStorage.setItem(ACTIVE_WORKSPACE_KEY, workspaceId);
  }, []);

  const signIn = React.useCallback(
    async (email: string, password: string, portal: LoginPortal = "employee") => {
      if (!isSupabaseConfigured) {
        throw new Error(
          "Supabase credentials are not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env."
        );
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      if (!data.user) {
        throw new Error("Authentication did not return an active user.");
      }

      let { profile: loadedProfile, memberships: loadedMemberships } =
        await fetchUserIdentity(data.user.id);

      if (loadedProfile && !loadedProfile.is_active) {
        await supabase.auth.signOut();
        throw new Error(
          "Your account has been deactivated by your company administrator."
        );
      }

      if (loadedMemberships.length === 0) {
        const pendingCompany = data.user.user_metadata?.pending_company_name;
        const canResumeAdminProvisioning =
          portal === "admin" &&
          Boolean(data.user.email_confirmed_at) &&
          typeof pendingCompany === "string" &&
          pendingCompany.trim().length >= 2;

        if (canResumeAdminProvisioning) {
          const { error: wsErr } = await supabase.rpc(
            "complete_admin_signup_workspace",
            { p_company_name: pendingCompany.trim() }
          );
          if (wsErr) {
            throw new AuthFlowError(
              "provisioning",
              `Email is verified, but company workspace provisioning failed: ${extractAuthErrorMessage(
                wsErr,
                "Check Supabase database migrations."
              )}`
            );
          }
          const refreshed = await fetchUserIdentity(data.user.id);
          loadedProfile = refreshed.profile;
          loadedMemberships = refreshed.memberships;
        }
      }

      if (!loadedProfile || !loadedProfile.is_active || loadedMemberships.length === 0) {
        await supabase.auth.signOut();
        throw new Error(
          "Your account has been deactivated or is not assigned to an organization. Contact your company administrator."
        );
      }

      const adminMemberships = loadedMemberships.filter((m) => m.role === "admin");

      if (portal === "admin" && adminMemberships.length === 0) {
        await supabase.auth.signOut();
        throw new Error(
          "This portal is restricted to authorized company administrators. Use Employee Login instead."
        );
      }

      const chosenMembership =
        portal === "admin" ? adminMemberships[0] : loadedMemberships[0];

      window.localStorage.setItem(ACTIVE_WORKSPACE_KEY, chosenMembership.workspace.id);
      setActiveWorkspaceId(chosenMembership.workspace.id);
      setIsDeactivated(false);
      setProfile(loadedProfile);
      setMemberships(loadedMemberships);

      return {
        mustChangePassword: Boolean(loadedProfile.must_change_password),
        role: chosenMembership.role,
      };
    },
    []
  );

  const signOut = React.useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    window.localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
    setActiveWorkspaceId(null);
    setMemberships([]);
    setProfile(null);
    setIsDeactivated(false);
  }, []);

  const requestPasswordReset = React.useCallback(async (email: string) => {
    if (!isSupabaseConfigured) {
      throw new Error("Supabase environment variables are not configured.");
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
  }, []);

  const updatePassword = React.useCallback(async (newPassword: string) => {
    if (!isSupabaseConfigured) {
      throw new Error("Supabase environment variables are not configured.");
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
  }, []);

  const completeFirstLoginPasswordChange = React.useCallback(
    async (newPassword: string) => {
      if (!isSupabaseConfigured || !user) {
        throw new Error("Authentication required.");
      }
      const { error: authUpdErr } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (authUpdErr) throw authUpdErr;

      const { error: rpcErr } = await supabase.rpc(
        "complete_first_login_password_change"
      );
      if (rpcErr) throw rpcErr;

      await loadUserContext(user);
    },
    [loadUserContext, user]
  );

  const startAdminSignup = React.useCallback(
    async ({
      companyName,
      fullName,
      email,
      password,
    }: {
      companyName: string;
      fullName: string;
      email: string;
      password: string;
    }) => {
      if (!isSupabaseConfigured) {
        throw new Error(
          "Supabase credentials are not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env."
        );
      }

      const normalizedEmail = email.trim().toLowerCase();

      // Prevent duplicate corporate domain claims before dispatching OTP
      const { data: domainAvailable, error: domainCheckErr } = await supabase.rpc(
        "check_corporate_domain_available",
        { p_email: normalizedEmail }
      );
      if (!domainCheckErr && domainAvailable === false) {
        throw new Error(
          "A company workspace is already registered for this corporate email domain. Contact your organization's administrator instead of creating a duplicate company."
        );
      }

      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            department: "Administration",
            job_title: "Company Administrator",
            pending_company_name: companyName.trim(),
            must_change_password: false,
          },
        },
      });

      if (error) throw error;

      // Empty identities array indicates an already-registered email in Supabase Auth
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error(
          "An account with this email already exists. Sign in at Admin Login or reset your password."
        );
      }

      if (data.session) {
        await supabase.auth.signOut();
        throw new Error(
          "Email OTP confirmation is required before company creation. Enable 'Confirm email' and the 8-digit {{ .Token }} template in Supabase Authentication -> Email."
        );
      }

      return { email: normalizedEmail };
    },
    []
  );

  const verifyAdminSignupOtp = React.useCallback(
    async ({
      email,
      token,
      companyName,
    }: {
      email: string;
      token: string;
      companyName: string;
    }) => {
      if (!isSupabaseConfigured) {
        throw new Error("Supabase environment variables are not configured.");
      }

      const normalizedEmail = email.trim().toLowerCase();
      const sanitizedToken = token.replace(/\D/g, "");

      let verifiedUser: User | null = null;

      if (
        session?.user &&
        session.user.email?.toLowerCase() === normalizedEmail &&
        session.user.email_confirmed_at
      ) {
        verifiedUser = session.user;
      } else {
        const { data, error } = await supabase.auth.verifyOtp({
          email: normalizedEmail,
          token: sanitizedToken,
          type: "signup",
        });

        if (error) {
          throw new AuthFlowError(
            "otp",
            extractAuthErrorMessage(
              error,
              "Invalid or expired 8-digit OTP. Request a new code if needed."
            )
          );
        }
        if (!data.user || !data.session) {
          throw new AuthFlowError(
            "otp",
            "OTP verification did not establish a valid session."
          );
        }
        verifiedUser = data.user;
      }

      const { data: wsData, error: wsErr } = await supabase.rpc(
        "complete_admin_signup_workspace",
        { p_company_name: companyName.trim() }
      );

      if (wsErr) {
        // Keep the confirmed session alive so provisioning can resume cleanly once DB is ready
        throw new AuthFlowError(
          "provisioning",
          `Email OTP verified successfully, but company workspace provisioning failed: ${extractAuthErrorMessage(
            wsErr,
            "Ensure all Supabase SQL migrations (0001-0009) are applied."
          )}`
        );
      }

      const createdWs = wsData as Workspace;
      window.localStorage.setItem(ACTIVE_WORKSPACE_KEY, createdWs.id);
      setActiveWorkspaceId(createdWs.id);
      await loadUserContext(verifiedUser);
    },
    [loadUserContext, session]
  );

  const completePendingAdminWorkspace = React.useCallback(
    async (companyName: string) => {
      if (!isSupabaseConfigured || !user) {
        throw new Error("Authenticated verified user required.");
      }
      if (!user.email_confirmed_at) {
        throw new AuthFlowError(
          "otp",
          "Email OTP verification is required before creating a company workspace."
        );
      }
      const { data: wsData, error: wsErr } = await supabase.rpc(
        "complete_admin_signup_workspace",
        { p_company_name: companyName.trim() }
      );
      if (wsErr) {
        throw new AuthFlowError(
          "provisioning",
          `Company workspace provisioning failed: ${extractAuthErrorMessage(
            wsErr,
            "Ensure all Supabase SQL migrations are applied."
          )}`
        );
      }
      const createdWs = wsData as Workspace;
      window.localStorage.setItem(ACTIVE_WORKSPACE_KEY, createdWs.id);
      setActiveWorkspaceId(createdWs.id);
      await loadUserContext(user);
    },
    [loadUserContext, user]
  );

  const resendAdminSignupOtp = React.useCallback(async (email: string) => {
    if (!isSupabaseConfigured) {
      throw new Error("Supabase environment variables are not configured.");
    }
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim().toLowerCase(),
    });
    if (error) throw error;
  }, []);

  const refreshSessionData = React.useCallback(async () => {
    await loadUserContext(user);
  }, [loadUserContext, user]);

  const pendingAdminCompanyName = React.useMemo(() => {
    if (!user || activeMembership || isDeactivated) return null;
    if (!user.email_confirmed_at) return null;
    const raw = user.user_metadata?.pending_company_name;
    return typeof raw === "string" && raw.trim().length >= 2 ? raw.trim() : null;
  }, [user, activeMembership, isDeactivated]);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        memberships,
        activeWorkspace: activeMembership?.workspace ?? null,
        activeRole: activeMembership?.role ?? null,
        pendingAdminCompanyName,
        mustChangePassword: Boolean(profile?.must_change_password),
        isDeactivated,
        isLoading,
        authError,
        isConfigured: isSupabaseConfigured,
        signIn,
        signOut,
        requestPasswordReset,
        updatePassword,
        completeFirstLoginPasswordChange,
        startAdminSignup,
        verifyAdminSignupOtp,
        completePendingAdminWorkspace,
        resendAdminSignupOtp,
        switchWorkspace,
        refreshSessionData,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
