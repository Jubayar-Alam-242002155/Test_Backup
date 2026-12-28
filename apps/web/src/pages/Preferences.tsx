import { useQuery } from '@tanstack/react-query';
import { Card, ChoiceCard, DetailRow, PageHeader } from '../components/ui';
import { api } from '../lib/api';
import { browserTimeZone } from '../lib/format';
import { useSidebarCollapsed, useTheme, type ThemePref } from '../lib/theme';

const THEMES: { value: ThemePref; title: string; text: string }[] = [
  { value: 'system', title: 'System', text: 'Follow your operating system’s light or dark setting.' },
  { value: 'light', title: 'Light', text: 'Always use the light theme.' },
  { value: 'dark', title: 'Dark', text: 'Always use the dark theme.' },
];

export function PreferencesPage() {
  const { pref, setPref } = useTheme();
  const { collapsed, setCollapsed } = useSidebarCollapsed();
  const health = useQuery({ queryKey: ['health'], queryFn: () => api.get<{ version: string }>('/health') });
  return (
    <>
      <PageHeader title="Preferences" description="Settings for this browser. They are saved on this device only." />
      <div className="max-w-3xl space-y-5">
        <Card title="Theme">
          <fieldset>
            <legend className="sr-only">Theme</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {THEMES.map((t) => (
                <ChoiceCard key={t.value} name="theme" checked={pref === t.value} onChange={() => setPref(t.value)} title={t.title} icon={t.value === 'system' ? 'monitor' : t.value === 'light' ? 'sun' : 'moon'}>{t.text}</ChoiceCard>
              ))}
            </div>
          </fieldset>
        </Card>
        <Card title="Sidebar" description="On wide screens." className="max-lg:hidden">
          <fieldset>
            <legend className="sr-only">Sidebar</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <ChoiceCard name="sidebar" checked={!collapsed} onChange={() => setCollapsed(false)} title="Expanded" icon="sidebar">Icons with labels.</ChoiceCard>
              <ChoiceCard name="sidebar" checked={collapsed} onChange={() => setCollapsed(true)} title="Collapsed" icon="chevronLeft">Icons only, more room for tables.</ChoiceCard>
            </div>
          </fieldset>
        </Card>
        <Card title="About">
          <dl className="divide-y divide-line">
            <DetailRow label="Version">{health.data ? `GitVault ${health.data.version}` : '—'}</DetailRow>
            <DetailRow label="Time zone">{browserTimeZone()} <span className="text-muted">(times are shown in your browser’s time zone)</span></DetailRow>
          </dl>
        </Card>
      </div>
    </>
  );
}
