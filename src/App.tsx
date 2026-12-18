import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@/contexts/ToastContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { LoadingScreen } from "@/components/branding/LoadingScreen";
import { LoginEntryPage } from "@/pages/auth/LoginEntryPage";
import { PortalLoginPage } from "@/pages/auth/PortalLoginPage";
import { AdminSignupPage } from "@/pages/auth/AdminSignupPage";
import { ResetPasswordPage } from "@/pages/auth/ResetPasswordPage";
import { OverviewPage } from "@/pages/OverviewPage";
import { ProjectsPage } from "@/pages/ProjectsPage";
import { ProjectDetailPage } from "@/pages/ProjectDetailPage";
import { TasksPage } from "@/pages/TasksPage";
import { SettingsPage } from "@/pages/SettingsPage";

// Route-level code splitting for heavier secondary/analytics views
const TeamPage = lazy(() =>
  import("@/pages/TeamPage").then((m) => ({ default: m.TeamPage }))
);
const CalendarPage = lazy(() =>
  import("@/pages/CalendarPage").then((m) => ({ default: m.CalendarPage }))
);
const TimelinePage = lazy(() =>
  import("@/pages/TimelinePage").then((m) => ({ default: m.TimelinePage }))
);
const RepositoryPage = lazy(() =>
  import("@/pages/RepositoryPage").then((m) => ({ default: m.RepositoryPage }))
);
const MessagesPage = lazy(() =>
  import("@/pages/MessagesPage").then((m) => ({ default: m.MessagesPage }))
);
const NotificationsPage = lazy(() =>
  import("@/pages/NotificationsPage").then((m) => ({
    default: m.NotificationsPage,
  }))
);
const ReportsPage = lazy(() =>
  import("@/pages/ReportsPage").then((m) => ({ default: m.ReportsPage }))
);
const SupportPage = lazy(() =>
  import("@/pages/SupportPage").then((m) => ({ default: m.SupportPage }))
);
const DeveloperSupportPage = lazy(() =>
  import("@/pages/DeveloperSupportPage").then((m) => ({
    default: m.DeveloperSupportPage,
  }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter
            future={{
              v7_startTransition: true,
              v7_relativeSplatPath: true,
            }}
          >
            <Suspense fallback={<LoadingScreen />}>
              <Routes>
                <Route path="/login" element={<LoginEntryPage />} />
                <Route
                  path="/admin/login"
                  element={<PortalLoginPage portal="admin" />}
                />
                <Route path="/admin/signup" element={<AdminSignupPage />} />
                <Route
                  path="/employee/login"
                  element={<PortalLoginPage portal="employee" />}
                />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/register" element={<Navigate to="/login" replace />} />
                <Route
                  path="/developer/support"
                  element={<DeveloperSupportPage />}
                />

                <Route
                  element={
                    <ProtectedRoute>
                      <AppLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route path="/overview" element={<OverviewPage />} />
                  <Route path="/projects" element={<ProjectsPage />} />
                  <Route
                    path="/projects/:projectId"
                    element={<ProjectDetailPage />}
                  />
                  <Route path="/tasks" element={<TasksPage />} />
                  <Route
                    path="/my-tasks"
                    element={<TasksPage initialScope="mine" />}
                  />
                  <Route
                    path="/kanban"
                    element={<TasksPage initialView="kanban" />}
                  />
                  <Route path="/team" element={<TeamPage />} />
                  <Route path="/calendar" element={<CalendarPage />} />
                  <Route path="/timeline" element={<TimelinePage />} />
                  <Route path="/repository" element={<RepositoryPage />} />
                  <Route
                    path="/documents"
                    element={<RepositoryPage defaultTab="documents" />}
                  />
                  <Route path="/messages" element={<MessagesPage />} />
                  <Route path="/notifications" element={<NotificationsPage />} />
                  <Route path="/reports" element={<ReportsPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/support" element={<SupportPage />} />
                </Route>

                <Route path="/" element={<Navigate to="/overview" replace />} />
                <Route path="*" element={<Navigate to="/overview" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;
