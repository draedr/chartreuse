import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { M3eThemeIcon } from '@m3e/react/theme';
import { api } from '../api/client';
import { Section } from '../components/ui';
import { Segmented } from '../components/filters';
import { Button, Icon, Select, Switch, TextField, toast } from '../components/m3';
import { SettingsSkeleton } from '../components/skeletons';
import {
  DEFAULT_THEME,
  SEED_PRESETS,
  useAppTheme,
  type ColorScheme,
  type ContrastLevel,
  type ThemeVariant,
} from '../theme/ThemeProvider';

export function SettingsPage() {
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: ['settings'], queryFn: api.settings });

  const [cardsDir, setCardsDir] = useState('');
  const [lorebooksDir, setLorebooksDir] = useState('');
  const [cronCards, setCronCards] = useState('');
  const [cronLorebooks, setCronLorebooks] = useState('');

  useEffect(() => {
    if (settings.data) {
      setCardsDir(settings.data.watchCardsDir);
      setLorebooksDir(settings.data.watchLorebooksDir);
      setCronCards(settings.data.scanCronCards);
      setCronLorebooks(settings.data.scanCronLorebooks);
    }
  }, [settings.data]);

  const save = useMutation({
    mutationFn: () =>
      api.putSettings({
        watchCardsDir: cardsDir,
        watchLorebooksDir: lorebooksDir,
        scanCronCards: cronCards,
        scanCronLorebooks: cronLorebooks,
      }),
    onSuccess: () => {
      toast('Saved — watchers restarted');
      void queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (err) => toast(`Failed: ${err instanceof Error ? err.message : String(err)}`),
  });
  const reindex = useMutation({
    mutationFn: api.reindex,
    onSuccess: () => toast('Search index rebuilt'),
    onError: (err) => toast(`Failed: ${err instanceof Error ? err.message : String(err)}`),
  });
  const setRenderHtml = useMutation({
    mutationFn: (renderHtml: boolean) => api.putSettings({ renderHtml }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['settings'] }),
  });

  const counts = settings.data?.counts;
  const renderHtml = settings.data?.renderHtml ?? false;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="font-display text-3xl">Settings</h1>

      <AppearanceSection />

      {settings.isLoading && <SettingsSkeleton />}

      {counts && (
        <div className="grid grid-cols-3 gap-3">
          <Stat label="characters" value={counts.characters} />
          <Stat label="lorebooks" value={counts.lorebooks} />
          <Stat label="quarantined" value={counts.quarantined} />
        </div>
      )}

      {settings.data && (
        <>
          <Section className="space-y-4">
            <h2 className="font-display text-xl">Watch folders</h2>
            <p className="text-xs text-ink-muted">
              Files dropped into these folders are imported automatically. When running in Docker
              these are <em>container</em> paths — change the host side via the bind mounts in
              docker-compose.yml.
            </p>
            <TextField
              label="Character cards folder (.png / .json)"
              value={cardsDir}
              onChange={setCardsDir}
              mono
              className="w-full"
            />
            <TextField
              label="Lorebooks folder (.json)"
              value={lorebooksDir}
              onChange={setLorebooksDir}
              mono
              className="w-full"
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Scan schedule — cards"
                value={cronCards}
                onChange={setCronCards}
                mono
                hint="cron syntax"
                className="w-full"
              />
              <TextField
                label="Scan schedule — lorebooks"
                value={cronLorebooks}
                onChange={setCronLorebooks}
                mono
                hint="cron syntax"
                className="w-full"
              />
            </div>
            <p className="text-xs text-ink-muted">
              Schedules use standard cron syntax (e.g. <code>*/5 * * * *</code> = every 5 minutes).
            </p>
            <Button variant="filled" icon="check" onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending ? 'Saving…' : 'Save & restart watchers'}
            </Button>
          </Section>

          <Section className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl">Content rendering</h2>
              <p className="text-xs text-ink-muted">
                Render markdown and HTML in card fields and chat messages. Leave off to show the raw
                text — only enable for content you trust, since cards can embed arbitrary HTML.
              </p>
            </div>
            <Switch
              label="Render markdown and HTML"
              checked={renderHtml}
              disabled={setRenderHtml.isPending}
              onChange={(v) => setRenderHtml.mutate(v)}
            />
          </Section>

          <Section className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl">Search index</h2>
              <p className="text-xs text-ink-muted">
                Rebuild the fulltext index if search results ever look stale.
              </p>
            </div>
            <Button
              variant="outlined"
              icon="refresh"
              onClick={() => reindex.mutate()}
              disabled={reindex.isPending}
            >
              {reindex.isPending ? 'Rebuilding…' : 'Rebuild index'}
            </Button>
          </Section>
        </>
      )}
    </div>
  );
}

/** Theme mode + dynamic color seed (+ palette variant / contrast). Stored per browser. */
function AppearanceSection() {
  const { prefs, update } = useAppTheme();
  const isPreset = SEED_PRESETS.some((p) => p.color.toLowerCase() === prefs.seed.toLowerCase());

  return (
    <Section className="space-y-5">
      <div>
        <h2 className="font-display text-xl">Appearance</h2>
        <p className="text-xs text-ink-muted">
          Material 3 dynamic color: every surface and accent is derived from the seed color.
          Saved in this browser.
        </p>
      </div>

      <Row label="Mode">
        <Segmented<ColorScheme>
          label="Color mode"
          value={prefs.scheme}
          onChange={(scheme) => update({ scheme })}
          options={[
            { value: 'light', label: 'Light', icon: 'light_mode' },
            { value: 'dark', label: 'Dark', icon: 'dark_mode' },
            { value: 'auto', label: 'System' },
          ]}
        />
      </Row>

      <Row label="Color">
        <div className="flex flex-wrap items-center gap-2">
          {SEED_PRESETS.map((p) => {
            const active = p.color.toLowerCase() === prefs.seed.toLowerCase();
            return (
              <button
                key={p.color}
                type="button"
                title={p.name}
                aria-label={`${p.name} theme`}
                aria-pressed={active}
                onClick={() => update({ seed: p.color })}
                className={`rounded-full p-0.5 transition-all ${
                  active ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface' : 'hover:scale-110'
                }`}
              >
                <M3eThemeIcon color={p.color} variant={prefs.variant} className="block h-10 w-10" />
              </button>
            );
          })}
          <label
            title="Custom color"
            className={`relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-surface-3 text-ink-muted transition-all hover:scale-110 ${
              !isPreset ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface' : ''
            }`}
            style={!isPreset ? { backgroundColor: prefs.seed } : undefined}
          >
            {isPreset && <Icon name="palette" />}
            <input
              type="color"
              value={prefs.seed}
              aria-label="Custom theme color"
              onChange={(e) => update({ seed: e.target.value })}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>
          <span className="ml-1 font-mono text-xs text-ink-muted">{prefs.seed}</span>
        </div>
      </Row>

      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label="Palette style"
          value={prefs.variant}
          onChange={(v) => update({ variant: v as ThemeVariant })}
          options={[
            { value: 'tonal-spot', label: 'Tonal spot (default)' },
            { value: 'vibrant', label: 'Vibrant' },
            { value: 'expressive', label: 'Expressive' },
            { value: 'fidelity', label: 'Fidelity' },
            { value: 'content', label: 'Content' },
            { value: 'neutral', label: 'Neutral' },
          ]}
        />
        <Select
          label="Contrast"
          value={prefs.contrast}
          onChange={(v) => update({ contrast: v as ContrastLevel })}
          options={[
            { value: 'standard', label: 'Standard' },
            { value: 'medium', label: 'Medium' },
            { value: 'high', label: 'High' },
          ]}
        />
      </div>

      <Button variant="text" icon="refresh" onClick={() => update(DEFAULT_THEME)}>
        Reset to default
      </Button>
    </Section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
      <span className="w-16 text-sm font-medium">{label}</span>
      {children}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[var(--radius-xl-m3)] bg-primary-container p-4 text-center text-on-primary-container">
      <div className="font-display text-3xl">{value}</div>
      <div className="text-xs opacity-80">{label}</div>
    </div>
  );
}
