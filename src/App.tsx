import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useApp } from './context/app';
import { Shell } from './components/layout/Shell';
import { Loading } from './components/ui';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';

const Analytics = lazy(() => import('./pages/Analytics'));
const ActivityLogs = lazy(() => import('./pages/ActivityLogs'));
const Assistant = lazy(() => import('./pages/Assistant'));
const Composer = lazy(() => import('./pages/Composer'));
const Integrations = lazy(() => import('./pages/Integrations'));
const Shortcuts = lazy(() => import('./pages/Shortcuts'));
const ShortcutEdit = lazy(() => import('./pages/ShortcutEdit'));
const Studio = lazy(() => import('./pages/Studio'));
const History = lazy(() => import('./pages/History'));
const Settings = lazy(() => import('./pages/Settings'));
const Triggers = lazy(() => import('./pages/Triggers'));
const Clipboard = lazy(() => import('./pages/Clipboard'));
const Vault = lazy(() => import('./pages/Vault'));
const Notes = lazy(() => import('./pages/Notes'));
const Widgets = lazy(() => import('./pages/Widgets'));
const Device = lazy(() => import('./pages/Device'));
const ApiConfig = lazy(() => import('./pages/ApiConfig'));
const WorkflowList = lazy(() => import('./pages/Workflows').then((m) => ({ default: m.WorkflowList })));
const WorkflowEdit = lazy(() => import('./pages/Workflows').then((m) => ({ default: m.WorkflowEdit })));

export default function App() {
  const { user, booting } = useApp();
  if (booting) return <Loading label="Opening your local workspace…" />;
  if (!user) return <Login />;
  return (
    <BrowserRouter>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<Dashboard />} />
            <Route path="analytics" element={<Analytics />} />
            <Route path="activity" element={<ActivityLogs />} />
            <Route path="assistant" element={<Assistant />} />
            <Route path="composer" element={<Composer />} />
            <Route path="integrations" element={<Integrations />} />
            <Route path="shortcuts" element={<Shortcuts />} />
            <Route path="shortcuts/:id/edit" element={<ShortcutEdit />} />
            <Route path="workflows" element={<WorkflowList />} />
            <Route path="workflows/:id" element={<WorkflowEdit />} />
            <Route path="history" element={<History />} />
            <Route path="triggers" element={<Triggers />} />
            <Route path="clipboard" element={<Clipboard />} />
            <Route path="vault" element={<Vault />} />
            <Route path="notes" element={<Notes />} />
            <Route path="widgets" element={<Widgets />} />
            <Route path="device" element={<Device />} />
            <Route path="api-config" element={<ApiConfig />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
          {/* Shortcut Studio is the full-screen "create new shortcut" workspace:
              no Shell sidebar/header. Still behind login because App renders
              <Login/> when there is no user. */}
          <Route
            path="shortcuts/new"
            element={(
              <Suspense fallback={<Loading label="Opening Shortcut Studio…" />}>
                <Studio />
              </Suspense>
            )}
          />
          {/* Legacy URL from before the rename: keep old links/bookmarks working. */}
          <Route path="shortcuts/edit" element={<Navigate to="/shortcuts/new" replace />} />
        </Routes>
    </BrowserRouter>
  );
}
