import { useLocation, Link } from 'react-router-dom';
import { Hourglass } from 'lucide-react';
import { NAV } from '../components/layout/nav';
import { PageHeader, Panel, Badge } from '../components/ui';

export default function ComingSoon() {
  const { pathname } = useLocation();
  const group = NAV.find((g) => g.items.some((i) => i.to === pathname));
  const item = group?.items.find((i) => i.to === pathname);
  return (
    <>
      <PageHeader title={item?.label ?? 'Not found'} crumbs={[{ label: group?.title ?? 'App' }, { label: item?.label ?? 'Not found' }]} />
      <Panel>
        <div className="mx-auto flex max-w-lg flex-col items-center gap-3 py-8 text-center">
          <Hourglass className="text-mute" />
          <Badge tone="warn">Not integrated yet · Phase 2</Badge>
          <p className="text-sm text-mute">{item?.blurb ?? 'This page does not exist.'}</p>
          <p className="text-xs text-mute">Phase 1 intentionally ships only the 8 core modules. Nothing on this page is fake or simulated.</p>
          <Link to="/" className="btn mt-2">Back to Dashboard</Link>
        </div>
      </Panel>
    </>
  );
}
