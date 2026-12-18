import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@/contexts/ToastContext";
import { Sidebar } from "@/components/layout/Sidebar";
import { LoginEntryPage } from "@/pages/auth/LoginEntryPage";
import { SupportPage } from "@/pages/SupportPage";
import { DeveloperSupportPage } from "@/pages/DeveloperSupportPage";

const mockAuthState = {
  session: { access_token: "token-1" } as never,
  user: { id: "user-1", email: "employee@company-a.test" } as {
    id: string;
    email?: string;
  } | null,
  profile: {
    id: "user-1",
    email: "employee@company-a.test",
    full_name: "Sohini Das",
    avatar_url: null,
    department: "Operations",
    job_title: "Coordinator",
    is_active: true,
    must_change_password: false,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
  memberships: [],
  activeWorkspace: {
    id: "ws-company-a",
    name: "Acme Workspace",
    slug: "acme",
    description: "",
    contact_email: "admin@company-a.test",
    industry: "Software",
    location: "Kolkata",
    website: "",
    is_demo: false,
    created_by: "admin-1",
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
  activeRole: "team_member" as const,
  pendingAdminCompanyName: null,
  mustChangePassword: false,
  isDeactivated: false,
  isLoading: false,
  authError: null,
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

const mockSupportHookState = {
  isPlatformOwner: false,
  myTickets: [
    {
      id: "ticket-1",
      ticket_ref: "WS-20261217-ABC123",
      workspace_id: "ws-company-a",
      requester_id: "user-1",
      category: "Technical Issue" as const,
      subject: "Calendar date selector alignment",
      description: "Detailed issue description text here.",
      priority: "medium" as const,
      status: "open" as const,
      current_page: "/calendar",
      attachment_path: null,
      attachment_name: null,
      attachment_type: null,
      attachment_size: null,
      resolved_at: null,
      created_at: "2026-12-17T08:00:00Z",
      updated_at: "2026-12-17T08:00:00Z",
    },
  ],
  ownerTickets: [
    {
      id: "ticket-1",
      ticket_ref: "WS-20261217-ABC123",
      workspace_id: "ws-company-a",
      requester_id: "user-1",
      category: "Complaint" as const,
      subject: "Export timeout on large project",
      description: "Long description from Acme employee.",
      priority: "high" as const,
      status: "open" as const,
      current_page: "/projects",
      attachment_path: null,
      attachment_name: null,
      attachment_type: null,
      attachment_size: null,
      resolved_at: null,
      created_at: "2026-12-17T08:00:00Z",
      updated_at: "2026-12-17T08:00:00Z",
      company_name: "Acme Workspace",
      requester: {
        id: "user-1",
        full_name: "Sohini Das",
        email: "employee@company-a.test",
        avatar_url: null,
        department: "Operations",
        job_title: "Coordinator",
      },
      reply_count: 0,
    },
  ],
};

vi.mock("@/contexts/AuthContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/AuthContext")>(
    "@/contexts/AuthContext"
  );
  return {
    ...actual,
    useAuth: () => mockAuthState,
  };
});

vi.mock("@/hooks/useSupport", () => ({
  getSupportAttachmentSignedUrl: vi.fn().mockResolvedValue("https://signed.test/img.png"),
  useMySupportTickets: () => ({
    data: mockSupportHookState.myTickets,
    isLoading: false,
  }),
  useSupportTicketDetail: (ticketId: string | null) => ({
    data: ticketId
      ? {
          ticket: mockSupportHookState.myTickets[0],
          replies: [
            {
              id: "reply-1",
              ticket_id: ticketId,
              author_role: "developer" as const,
              message: "We fixed the alignment bug in production.",
              created_at: "2026-12-17T09:00:00Z",
              author: {
                id: "owner-1",
                full_name: "Private Owner Name",
                email: "private-owner@secret.dev",
                avatar_url: null,
              },
            },
          ],
        }
      : null,
    isLoading: false,
    error: null,
  }),
  useSubmitSupportTicket: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useUserSupportReply: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useOwnerWhoami: (enabled: boolean) => ({
    isLoading: false,
    data: enabled
      ? {
          isPlatformOwner: mockSupportHookState.isPlatformOwner,
          email: mockAuthState.user?.email ?? null,
        }
      : undefined,
  }),
  useOwnerTickets: () => ({
    data: mockSupportHookState.ownerTickets,
    isLoading: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
  }),
  useOwnerTicketDetail: () => ({
    data: null,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
  useOwnerReply: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useOwnerUpdateStatus: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useOwnerAddInternalNote: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

function renderWithProviders(ui: React.ReactNode, initialPath = "/support") {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter
          initialEntries={[initialPath]}
          future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
        >
          {ui}
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe("Help & Support and Platform Owner Portal UI", () => {
  afterEach(() => {
    cleanup();
    mockAuthState.user = { id: "user-1", email: "employee@company-a.test" } as never;
    mockSupportHookState.isPlatformOwner = false;
  });

  it("shows Help & Support near the bottom of the Sidebar without any developer portal links", () => {
    const { container } = renderWithProviders(
      <Sidebar collapsed={false} onToggleCollapse={vi.fn()} />,
      "/overview"
    );
    expect(screen.getByText("Help & Support")).toBeInTheDocument();
    expect(container.innerHTML).not.toContain("/developer/support");
    expect(screen.queryByText(/Platform Owner|Developer Portal/i)).toBeNull();
  });

  it("shows no Platform Owner or Developer login option on the public portal selection screen", () => {
    const { container } = renderWithProviders(<LoginEntryPage />, "/login");
    expect(screen.getByText("Employee Login")).toBeInTheDocument();
    expect(screen.getByText("Admin Login")).toBeInTheDocument();
    expect(screen.queryByText(/Platform Owner|Developer/i)).toBeNull();
    expect(container.innerHTML).not.toContain("/developer");
  });

  it("displays developer replies under WorkSphere Support without exposing owner personal email or name", () => {
    renderWithProviders(<SupportPage />, "/support?ticket=ticket-1");
    expect(screen.getByText("WorkSphere Support")).toBeInTheDocument();
    expect(
      screen.getByText("We fixed the alignment bug in production.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/Private Owner Name|private-owner@secret\.dev/i)).toBeNull();
  });

  it("renders friendly user SupportPage copy, privacy card, and human-readable source page", () => {
    renderWithProviders(<SupportPage />, "/support?from=%2Ftasks");
    expect(screen.getByText("How can we help?")).toBeInTheDocument();
    expect(screen.getByText("Private & Secure")).toBeInTheDocument();
    expect(screen.getByText("Your Privacy Matters")).toBeInTheDocument();
    expect(screen.getByText("Request Details")).toBeInTheDocument();
    expect(screen.getByText("Tasks")).toBeInTheDocument();
    expect(screen.getByText("My Support Requests")).toBeInTheDocument();
    expect(
      screen.queryByText(/platform developer|platform owner/i)
    ).toBeNull();
  });

  it("denies access to /developer/support for regular company employees/admins", () => {
    mockSupportHookState.isPlatformOwner = false;
    renderWithProviders(<DeveloperSupportPage />, "/developer/support");
    expect(screen.getByText("Access Denied")).toBeInTheDocument();
    expect(
      screen.getByText(/restricted exclusively to authorized WorkSphere platform developers/i)
    ).toBeInTheDocument();
  });

  it("renders minimal WorkSphere Support sign-in screen without registration when signed out", () => {
    mockAuthState.user = null as never;
    renderWithProviders(<DeveloperSupportPage />, "/developer/support");
    expect(screen.getByText("WorkSphere Support")).toBeInTheDocument();
    expect(
      screen.getByText("Sign in to manage support requests.")
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Email Address")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign In" })).toBeInTheDocument();
    expect(screen.getByText("Back to Login")).toBeInTheDocument();
    expect(screen.queryByText(/Platform Owner Portal/i)).toBeNull();
    expect(screen.queryByText(/Developer Support Console/i)).toBeNull();
    expect(screen.queryByText(/No public registration/i)).toBeNull();
    expect(screen.queryByText(/Sign up|Register/i)).toBeNull();
  });

  it("renders Developer Support Console queue and counts for verified platform owners", () => {
    mockSupportHookState.isPlatformOwner = true;
    renderWithProviders(<DeveloperSupportPage />, "/developer/support");
    expect(screen.getByText("Platform Owner Support Console")).toBeInTheDocument();
    expect(screen.getByText("WS-20261217-ABC123")).toBeInTheDocument();
    expect(
      screen.getByText("Export timeout on large project")
    ).toBeInTheDocument();
    expect(screen.getByText("Acme Workspace")).toBeInTheDocument();
  });
});
