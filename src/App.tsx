import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useApp } from './context/app';
import { Shell } from './components/layout/Shell';
import { Loading } from './components/ui';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import ComingSoon from './pages/ComingSoon';
import { NAV } from './components/layout/nav';

const Analytics = lazy(() => import('./pages/Analytics'));
const ActivityLogs = lazy(() => import('./pages/ActivityLogs'));
const Assistant = lazy(() => import('./pages/Assistant'));
const Composer = lazy(() => import('./pages/Composer'));
const Integrations = lazy(() => import('./pages/Integrations'));
const Shortcuts = lazy(() => import('./pages/Shortcuts'));
const History = lazy(() => import('./pages/History'));
const Settings = lazy(() => import('./pages/Settings'));
const WorkflowList = lazy(() => import('./pages/Workflows').then((m) => ({ default: m.WorkflowList })));
const WorkflowEdit = lazy(() => import('./pages/Workflows').then((m) => ({ default: m.WorkflowEdit })));

export default function App() {
  const { user, booting } = useApp();
  if (booting) return <Loading />;
  if (!user) return <Login />;
  const phase2 = NAV.flatMap((g) => g.items).filter((i) => i.phase2);
  return (
    <BrowserRouter>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<Dashboard />} />
            <Route path="analytics" element={<Analytics />} />
            <Route path="activity" element={<ActivityLogs />} />
            <Route path="assistant" element={<Assistant />} />
            <Route path="composer" element={<Composer />} />
            <Route path="integrations" element={<Integrations />} />
            <Route path="shortcuts" element={<Shortcuts />} />
            <Route path="workflows" element={<WorkflowList />} />
            <Route path="workflows/:id" element={<WorkflowEdit />} />
            <Route path="history" element={<History />} />
            <Route path="settings" element={<Settings />} />
            {phase2.map((i) => <Route key={i.to} path={i.to.slice(1)} element={<ComingSoon />} />)}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
