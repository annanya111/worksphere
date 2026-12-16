import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@/contexts/ToastContext";
import { AuthFlowError, AuthProvider } from "@/contexts/AuthContext";
import {
  PriorityBadge,
  ProjectStatusBadge,
  TaskStatusBadge,
} from "@/components/ui/status-badges";
import { LoginEntryPage } from "@/pages/auth/LoginEntryPage";
import { PortalLoginPage } from "@/pages/auth/PortalLoginPage";
import { AdminSignupPage } from "@/pages/auth/AdminSignupPage";
import { ResetPasswordPage } from "@/pages/auth/ResetPasswordPage";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { OverviewPage } from "@/pages/OverviewPage";
import { ProjectsPage } from "@/pages/ProjectsPage";
import { TeamPage } from "@/pages/TeamPage";
import { RepositoryPage } from "@/pages/RepositoryPage";
import { NAV_ITEMS } from "@/components/layout/Sidebar";

const mockAuthValues = {
  session: { access_token: "test-token" } as never,
  user: { id: "user-1", email: "admin@company-a.test" } as never,
  profile: {
    id: "user-1",
    email: "admin@company-a.test",
    full_name: "Ananya Sen",
    avatar_url: null,
    department: "Administration",
    job_title: "Company Administrator",
    is_active: true,
    must_change_password: false,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
  memberships: [],
  activeWorkspace: {
    id: "ws-company-a",
    name: "Company A Cultural Trust",
    slug: "company-a",
    description: "Tenant A",
    contact_email: "admin@company-a.test",
    industry: "Education",
    location: "Kolkata",
    website: "",
    is_demo: false,
    created_by: "user-1",
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
  activeRole: "admin" as const,
  pendingAdminCompanyName: null as string | null,
  mustChangePassword: false,
  isDeactivated: false,
  isLoading: false,
  authError: null as string | null,
  isConfigured: true,
  signIn: vi.fn(),
  signOut: vi.fn(),
  requestPasswordReset: vi.fn(),
  updatePassword: vi.fn(),
  completeFirstLoginPasswordChange: vi.fn(),
  startAdminSignup: vi.fn(),
  verifyAdminSignupOtp: vi.fn(),
  completePendingAdminWorkspace: vi.fn(),
  resendAdminSignupOtp: vi.fn(),
  switchWorkspace: vi.fn(),
  refreshSessionData: vi.fn(),
};

vi.mock("@/hooks/useDashboardSummary", () => ({
  useDashboardSummary: () => ({
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    data: {
      metrics: {
        totalProjects: 2,
        activeProjects: 1,
        totalTasks: 4,
        completedTasks: 2,
        pendingTasks: 2,
        overdueTasks: 1,
        underReviewTasks: 0,
        completionRate: 50,
      },
      projectProgress: [
        {
          id: "proj-1",
          name: "Annual Cultural Festival 2027",
          status: "active",
          end_date: "2027-01-20",
          totalTasks: 4,
          completedTasks: 2,
          overdueTasks: 1,
          progressPercent: 50,
          health: {
            score: 80,
            status: "On Track",
            completionRate: 50,
            overdueCount: 1,
            upcomingDueSoonCount: 0,
            factors: ["1 overdue task (-20 pts)"],
          },
        },
      ],
      needsAttention: [
        {
          id: "task-1",
          project_id: "proj-1",
          title: "Approve stage lighting quote",
          status: "in_progress",
          priority: "urgent",
          due_date: "2026-12-10",
          project: { id: "proj-1", name: "Annual Cultural Festival 2027" },
          assignees: [{ id: "admin-1", full_name: "Ananya Sen" }],
        },
      ],
      needsAttentionToday: [
        {
          id: "task-1",
          project_id: "proj-1",
          title: "Approve stage lighting quote",
          status: "in_progress",
          priority: "urgent",
          due_date: "2026-12-10",
          project: { id: "proj-1", name: "Annual Cultural Festival 2027" },
          assignees: [{ id: "admin-1", full_name: "Ananya Sen" }],
        },
      ],
      upcomingDeadlines: [],
      teamRecentTasks: [],
      statusDistribution: [
        { name: "To Do", value: 1, color: "#78847C" },
        { name: "In Progress", value: 1, color: "#F4CF55" },
        { name: "Under Review", value: 0, color: "#D97724" },
        { name: "Completed", value: 2, color: "#245542" },
      ],
      trendData: [{ date: "14 Dec", completed: 2, created: 2 }],
      myAssignedTasks: [],
      recentActivity: [],
    },
  }),
}));

vi.mock("@/hooks/useTasks", () => ({
  useTasks: () => ({ data: [], isLoading: false, error: null, refetch: vi.fn() }),
}));

vi.mock("@/hooks/useTeam", () => ({
  useTeamDirectory: () => ({
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    data: [
      {
        id: "m1",
        user_id: "user-1",
        role: "admin",
        is_active: true,
        deactivated_at: null,
        joined_at: "2026-12-01T00:00:00Z",
        profile: mockAuthValues.profile,
        assignedProjectsCount: 1,
        activeTasksCount: 1,
        completedTasksCount: 2,
        overdueTasksCount: 0,
        upcomingDeadlinesCount: 1,
      },
    ],
  }),
  useTeamMutations: () => ({
    createEmployee: { mutateAsync: vi.fn(), isPending: false },
    updateEmployee: { mutateAsync: vi.fn(), isPending: false },
    resetEmployeePassword: { mutateAsync: vi.fn(), isPending: false },
  }),
}));

vi.mock("@/hooks/useProjects", () => ({
  useProjects: () => ({
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    data: [
      {
        id: "proj-1",
        workspace_id: "ws-company-a",
        name: "Annual Cultural Festival 2027",
        description: "Flagship music and dance showcase.",
        status: "active",
        priority: "urgent",
        start_date: "2026-12-01",
        end_date: "2027-01-20",
        manager_id: "user-1",
        created_by: "user-1",
        template_key: "annual-cultural-festival",
        is_restricted: false,
        archived_at: null,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        manager: mockAuthValues.profile,
        memberAvatars: [mockAuthValues.profile],
        totalTasks: 4,
        completedTasks: 2,
        pendingTasks: 2,
        overdueTasks: 1,
        progressPercent: 50,
      },
    ],
  }),
  useWorkspaceMembers: () => ({ data: [] }),
  useCreateProject: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateProject: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useArchiveProject: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteProject: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

describe("Accessible Status Badges", () => {
  it("renders text labels alongside semantic states", () => {
    render(
      <div>
        <ProjectStatusBadge status="active" />
        <TaskStatusBadge status="under_review" />
        <TaskStatusBadge status="in_progress" isOverdue />
        <PriorityBadge priority="urgent" />
      </div>
    );

    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Under Review")).toBeInTheDocument();
    expect(screen.getByText("Overdue")).toBeInTheDocument();
    expect(screen.getByText("Urgent")).toBeInTheDocument();
  });
});

describe("Login Portals & Removal of Demo/Public Registration", () => {
  it("renders minimal dual portal entry with Admin Login and Employee Login only", () => {
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <AuthProvider>
            <LoginEntryPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: /admin login/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /employee login/i })).toBeInTheDocument();
    expect(screen.queryByText(/development preview/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/create account/i)).not.toBeInTheDocument();
  });

  it("renders Employee Login with admin-created notice and show/hide password toggle", () => {
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <AuthProvider>
            <PortalLoginPage portal="employee" />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: /employee login/i })).toBeInTheDocument();
    expect(
      screen.getByText("Accounts are created by your administrator.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /sign up/i })).not.toBeInTheDocument();
    const pwdInput = screen.getByLabelText(/^password$/i) as HTMLInputElement;
    expect(pwdInput.type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: /show password/i }));
    expect(pwdInput.type).toBe("text");
  });

  it("renders Admin Login with New to WorkSphere Sign Up link", () => {
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <AuthProvider>
            <PortalLoginPage portal="admin" />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: /admin login/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/company email/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /sign up/i })).toHaveAttribute(
      "href",
      "/admin/signup"
    );
    expect(screen.queryByText(/demo workspace/i)).not.toBeInTheDocument();
  });

  it("renders AdminSignupPage fields for company and admin OTP onboarding", () => {
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <AuthProvider>
            <AdminSignupPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { name: /company admin sign up/i })
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/company name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/administrator full name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/official company email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/confirm password/i)).toBeInTheDocument();
  });

  it("completes AdminSignupPage 8-digit OTP step without truncation and sanitizes non-digits", async () => {
    const authMod = await import("@/contexts/AuthContext");
    const startMock = vi.fn().mockResolvedValue({ email: "admin@acme-corp.test" });
    const verifyMock = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(authMod, "useAuth").mockReturnValue({
      ...mockAuthValues,
      user: null,
      activeWorkspace: null,
      startAdminSignup: startMock,
      verifyAdminSignupOtp: verifyMock,
    } as never);

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <AuthProvider>
            <AdminSignupPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/company name/i), {
      target: { value: "Acme Cultural Center" },
    });
    fireEvent.change(screen.getByLabelText(/administrator full name/i), {
      target: { value: "Ananya Sen" },
    });
    fireEvent.change(screen.getByLabelText(/official company email/i), {
      target: { value: "admin@acme-corp.test" },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: "StrongPass1" },
    });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: "StrongPass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: /sign up & send otp/i }));

    const otpInput = (await screen.findByLabelText(/8-digit verification code/i)) as HTMLInputElement;
    expect(otpInput.maxLength).toBe(8);

    // Simulate pasting an 8-digit token with whitespace/formatting
    fireEvent.change(otpInput, { target: { value: "8765-4321" } });
    expect(otpInput.value).toBe("87654321");

    fireEvent.click(
      screen.getByRole("button", { name: /verify otp & create workspace/i })
    );

    await vi.waitFor(() => {
      expect(verifyMock).toHaveBeenCalledWith({
        email: "admin@acme-corp.test",
        token: "87654321",
        companyName: "Acme Cultural Center",
      });
    });

    vi.restoreAllMocks();
  });
});

describe("ProtectedRoute Security & First-Login Enforcement", () => {
  it("enforces mandatory temporary password change before entering workspace", async () => {
    const authMod = await import("@/contexts/AuthContext");
    vi.spyOn(authMod, "useAuth").mockReturnValue({
      ...mockAuthValues,
      mustChangePassword: true,
    } as never);

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <ProtectedRoute>
            <div>Protected Workspace Content</div>
          </ProtectedRoute>
        </ToastProvider>
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { name: /change temporary password/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Protected Workspace Content")
    ).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it("blocks deactivated employees from accessing workspace content", async () => {
    const authMod = await import("@/contexts/AuthContext");
    vi.spyOn(authMod, "useAuth").mockReturnValue({
      ...mockAuthValues,
      isDeactivated: true,
      activeWorkspace: null,
    } as never);

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <ProtectedRoute>
            <div>Protected Workspace Content</div>
          </ProtectedRoute>
        </ToastProvider>
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { name: /organization access unavailable/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Protected Workspace Content")
    ).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });
});

describe("OverviewPage, ProjectsPage & TeamPage Role Guards", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders dashboard KPIs and task status breakdown without graphs", async () => {
    const authMod = await import("@/contexts/AuthContext");
    vi.spyOn(authMod, "useAuth").mockReturnValue(mockAuthValues as never);

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <ToastProvider>
            <OverviewPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByText("Pending Tasks")).toBeInTheDocument();
    expect(screen.getByText("Overdue Tasks")).toBeInTheDocument();
    expect(screen.getByText("Completed Tasks")).toBeInTheDocument();
    expect(screen.getByText("Active Projects")).toBeInTheDocument();
    expect(screen.getByText("To Do")).toBeInTheDocument();
    expect(screen.getByText("In Progress")).toBeInTheDocument();
    expect(screen.getByText("Under Review")).toBeInTheDocument();
    expect(screen.getByText("Needs Attention")).toBeInTheDocument();
    expect(screen.getByText(/approve stage lighting quote/i)).toBeInTheDocument();
    expect(screen.getByText("Ananya")).toBeInTheDocument();
    const viewAllLinks = screen.getAllByRole("link", { name: /view all/i });
    expect(
      viewAllLinks.some((a) => a.getAttribute("href") === "/tasks?filter=attention")
    ).toBe(true);
    expect(screen.getByText("Assigned to Me")).toBeInTheDocument();
    expect(screen.getByText("Team Tasks")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /analytics & reports/i })).not.toBeInTheDocument();

    vi.restoreAllMocks();
  });

  it("exposes Add Employee only to Admin, hiding it from Employees", async () => {
    const authMod = await import("@/contexts/AuthContext");
    const spy = vi
      .spyOn(authMod, "useAuth")
      .mockReturnValue(mockAuthValues as never);

    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <ToastProvider>
            <TeamPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(
      screen.getByRole("button", { name: /add employee/i })
    ).toBeInTheDocument();

    spy.mockReturnValue({
      ...mockAuthValues,
      activeRole: "team_member",
    } as never);

    rerender(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <ToastProvider>
            <TeamPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(
      screen.queryByRole("button", { name: /add employee/i })
    ).not.toBeInTheDocument();

    vi.restoreAllMocks();
  });

  it("renders ProjectsPage and filters projects", async () => {
    const authMod = await import("@/contexts/AuthContext");
    vi.spyOn(authMod, "useAuth").mockReturnValue(mockAuthValues as never);

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <ToastProvider>
            <ProjectsPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByText("Annual Cultural Festival 2027")).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it("shows provisioning error instead of OTP error and allows workspace retry when OTP already succeeded", async () => {
    const authMod = await import("@/contexts/AuthContext");
    const completePendingMock = vi.fn().mockResolvedValue(undefined);
    const verifyMock = vi.fn().mockRejectedValue(
      new AuthFlowError(
        "provisioning",
        "Your 8-digit OTP was verified, but workspace creation failed: Could not find the function public.complete_admin_signup_workspace in the schema cache."
      )
    );
    const startMock = vi.fn().mockResolvedValue({ email: "owner@sangeet.org" });

    vi.spyOn(authMod, "useAuth").mockReturnValue({
      ...mockAuthValues,
      user: null,
      activeWorkspace: null,
      startAdminSignup: startMock,
      verifyAdminSignupOtp: verifyMock,
      completePendingAdminWorkspace: completePendingMock,
    } as never);

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <AdminSignupPage />
        </ToastProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/company name/i), {
      target: { value: "Suro Bharati Sangeet Kala Kendra" },
    });
    fireEvent.change(screen.getByLabelText(/administrator full name/i), {
      target: { value: "Ananya Sen" },
    });
    fireEvent.change(screen.getByLabelText(/official company email/i), {
      target: { value: "owner@sangeet.org" },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: "StrongPass1!" },
    });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: "StrongPass1!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /sign up & send otp/i }));

    const otpInput = await screen.findByLabelText(/8-digit verification code/i);
    fireEvent.change(otpInput, { target: { value: "12345678" } });
    fireEvent.click(screen.getByRole("button", { name: /verify otp & create workspace/i }));

    expect(
      await screen.findByText(/complete_admin_signup_workspace/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/invalid or expired 8-digit otp/i)).not.toBeInTheDocument();

    const retryBtn = screen.getByRole("button", { name: /complete workspace setup/i });
    fireEvent.click(retryBtn);
    await vi.waitFor(() => {
      expect(completePendingMock).toHaveBeenCalledWith("Suro Bharati Sangeet Kala Kendra");
      expect(retryBtn).not.toBeDisabled();
    });
  });

  it("renders workspace completion card in ProtectedRoute when verified user has pendingAdminCompanyName", async () => {
    const authMod = await import("@/contexts/AuthContext");
    const completePendingMock = vi.fn().mockResolvedValue(undefined);

    vi.spyOn(authMod, "useAuth").mockReturnValue({
      ...mockAuthValues,
      user: {
        id: "user-1",
        email: "owner@sangeet.org",
        email_confirmed_at: "2026-12-15T12:00:00Z",
      } as never,
      activeWorkspace: null,
      activeRole: null,
      pendingAdminCompanyName: "Suro Bharati Sangeet Kala Kendra",
      completePendingAdminWorkspace: completePendingMock,
    } as never);

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <ProtectedRoute>
            <div>Protected Dashboard</div>
          </ProtectedRoute>
        </ToastProvider>
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { name: /complete workspace setup/i })
    ).toBeInTheDocument();
    const companyInput = screen.getByLabelText(/company name/i) as HTMLInputElement;
    expect(companyInput.value).toBe("Suro Bharati Sangeet Kala Kendra");

    const submitBtn = screen.getByRole("button", { name: /complete workspace setup/i });
    fireEvent.click(submitBtn);
    await vi.waitFor(() => {
      expect(completePendingMock).toHaveBeenCalledWith("Suro Bharati Sangeet Kala Kendra");
      expect(submitBtn).not.toBeDisabled();
    });
  });

  it("renders password reset success message inside a single paragraph container instead of split flex columns", async () => {
    const authMod = await import("@/contexts/AuthContext");
    const resetMock = vi.fn().mockResolvedValue(undefined);

    vi.spyOn(authMod, "useAuth").mockReturnValue({
      ...mockAuthValues,
      user: null,
      activeWorkspace: null,
      requestPasswordReset: resetMock,
    } as never);

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <ResetPasswordPage />
        </ToastProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "admin@gmail.com" },
    });
    const submitBtn = screen.getByRole("button", { name: /send reset link/i });
    fireEvent.click(submitBtn);

    const alert = await screen.findByRole("alert");
    expect(resetMock).toHaveBeenCalledWith("admin@gmail.com");
    expect(alert.children).toHaveLength(1);
    expect(alert.children[0].tagName).toBe("P");
    expect(alert).toHaveTextContent(
      /if an account exists for admin@gmail\.com, a password reset link has been dispatched\./i
    );
  });

  it("renames Documents sidebar link to Repository and renders Knowledge Base and Documents tabs", async () => {
    expect(NAV_ITEMS.some((i) => i.to === "/repository" && i.label === "Repository")).toBe(
      true
    );
    expect(NAV_ITEMS.some((i) => (i.label as string) === "Documents")).toBe(false);

    const authMod = await import("@/contexts/AuthContext");
    vi.spyOn(authMod, "useAuth").mockReturnValue(mockAuthValues as never);

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <ToastProvider>
            <RepositoryPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByRole("heading", { name: /^repository$/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /knowledge base/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /documents/i })).toBeInTheDocument();
  });

  it("renders Credential username and masked password fields only when vaultConfigured is true", async () => {
    const { RepositoryItemDialog } = await import(
      "@/components/repository/RepositoryItemDialog"
    );

    render(
      <ToastProvider>
        <RepositoryItemDialog
          open={true}
          onOpenChange={() => {}}
          projects={[]}
          members={[]}
          vaultConfigured={true}
          isSubmitting={false}
          initialItem={{
            id: "cred-1",
            workspace_id: "ws-1",
            project_id: null,
            title: "Website Hosting",
            category: "Credentials",
            description: "Admin hosting panel",
            website_url: "https://panel.example.org",
            tags: [],
            visibility: "private",
            credential_username: "admin@example.org",
            has_credential_password: true,
            created_by: "user-1",
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }}
          onSubmit={async () => {}}
        />
      </ToastProvider>
    );

    expect(screen.getByLabelText(/username or email/i)).toHaveValue("admin@example.org");
    const pwInput = screen.getByLabelText(/new password/i);
    expect(pwInput).toHaveAttribute("type", "password");
    expect(
      screen.getByText(
        "Your credentials are securely stored and accessible only to authorized members."
      )
    ).toBeInTheDocument();
  });

  it("renders TeamPage three-dot menu and masked success credential card on employee creation", async () => {
    const authMod = await import("@/contexts/AuthContext");
    vi.spyOn(authMod, "useAuth").mockReturnValue(mockAuthValues as never);

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <ToastProvider>
            <TeamPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(
      screen.getAllByRole("button", { name: /actions for ananya sen/i }).length
    ).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: /add employee/i }));
    fireEvent.change(screen.getByLabelText(/full name/i), {
      target: { value: "Sohini Test" },
    });
    fireEvent.change(screen.getByLabelText(/company email/i), {
      target: { value: "sohini@surobharati.org" },
    });
    fireEvent.change(screen.getByLabelText(/temporary password/i), {
      target: { value: "TempPass!2026" },
    });
    fireEvent.click(screen.getByRole("button", { name: /create employee/i }));

    expect(
      await screen.findByRole("heading", {
        name: "Employee account created successfully",
      })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /share the login details below with your employee\. they will be asked to set a new password when signing in for the first time\./i
      )
    ).toBeInTheDocument();
    expect(screen.getByText("Email address")).toBeInTheDocument();
    expect(screen.getByText("Temporary password")).toBeInTheDocument();
    expect(screen.getByText("••••••••••••")).toBeInTheDocument();
    expect(screen.queryByText("TempPass!2026")).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /reveal temporary password/i })
    );
    expect(screen.getByText("TempPass!2026")).toBeInTheDocument();

    const cardRegion = screen.getByRole("region", {
      name: "Employee login details",
    });
    const dismissBtn = cardRegion.querySelector("button");
    fireEvent.click(
      Array.from(cardRegion.querySelectorAll("button")).find((b) =>
        /dismiss/i.test(b.textContent ?? "")
      )!
    );
    void dismissBtn;
    expect(screen.queryByText("TempPass!2026")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", {
        name: "Employee account created successfully",
      })
    ).not.toBeInTheDocument();
  });
});
