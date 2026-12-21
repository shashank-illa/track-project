import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute, RoleRoute } from './components/RouteGuards';
import AppShell from './components/AppShell';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import ProjectsPage from './pages/ProjectsPage';
import UsersAccessPage from './pages/UsersAccessPage';
import ProfilePage from './pages/ProfilePage';
import ProjectWorkspacePage from './pages/ProjectWorkspacePage';
import MyTicketsPage from './pages/MyTicketsPage';

function ShellLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Toaster richColors position="top-right" />
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route element={<ProtectedRoute />}>
            <Route element={<ShellLayout />}>
              <Route element={<RoleRoute allowed={['ADMIN']} />}>
                <Route path="/admin/dashboard" element={<DashboardPage />} />
                <Route path="/admin/users" element={<UsersAccessPage />} />
              </Route>

              <Route element={<RoleRoute allowed={['DEV', 'QA']} />}>
                <Route path="/dashboard" element={<DashboardPage />} />
              </Route>

              <Route path="/projects" element={<ProjectsPage />} />
              <Route path="/projects/:projectId" element={<ProjectWorkspacePage />} />
              <Route path="/my-tickets" element={<MyTicketsPage />} />
              <Route path="/profile" element={<ProfilePage />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}