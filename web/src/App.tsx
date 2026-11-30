import { lazy, Suspense, useState, type ComponentType } from 'react';
import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { Button, Icon, IconButton } from './components/m3';
import { CardGridSkeleton } from './components/skeletons';
import { useAppTheme } from './theme/ThemeProvider';

// Route-level code splitting: each page is its own chunk.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const named = <M extends Record<K, ComponentType<any>>, K extends keyof M & string>(
  load: () => Promise<M>,
  key: K,
) => lazy(() => load().then((m) => ({ default: m[key] as M[K] })));

const LibraryPage = named(() => import('./pages/LibraryPage'), 'LibraryPage');
const CharacterDetailPage = named(() => import('./pages/CharacterDetailPage'), 'CharacterDetailPage');
const ChatViewPage = named(() => import('./pages/ChatViewPage'), 'ChatViewPage');
const LorebooksPage = named(() => import('./pages/LorebooksPage'), 'LorebooksPage');
const LorebookDetailPage = named(() => import('./pages/LorebookDetailPage'), 'LorebookDetailPage');
const PersonasPage = named(() => import('./pages/PersonasPage'), 'PersonasPage');
const PersonaEditorPage = named(() => import('./pages/PersonaEditorPage'), 'PersonaEditorPage');
const ImportsPage = named(() => import('./pages/ImportsPage'), 'ImportsPage');
const SettingsPage = named(() => import('./pages/SettingsPage'), 'SettingsPage');
const ImportModal = named(() => import('./components/ImportModal'), 'ImportModal');

const navItems = [
  { to: '/', label: 'Library', icon: 'image' },
  { to: '/lorebooks', label: 'Lorebooks', icon: 'menu_book' },
  { to: '/personas', label: 'Personas', icon: 'person' },
  { to: '/imports', label: 'Imports', icon: 'upload' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
];

export function App() {
  const { dark, toggleDark } = useAppTheme();
  const [showImport, setShowImport] = useState(false);
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 bg-paper/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-2.5">
          <NavLink to="/" className="flex items-center">
            <span className="font-display text-xl font-semibold tracking-tight text-accent">
              Chartreuse
            </span>
          </NavLink>
          <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto text-sm [scrollbar-width:none]" aria-label="Main">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                title={item.label}
                aria-label={item.label}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex shrink-0 items-center gap-2 rounded-full px-4 py-2 font-medium transition-[background-color,color,border-radius] duration-300 ${
                    isActive
                      ? 'rounded-xl bg-accent-soft text-on-accent-soft'
                      : 'text-ink-muted hover:bg-surface-2 hover:text-ink'
                  }`
                }
              >
                <Icon name={item.icon} />
                <span className="hidden lg:inline">{item.label}</span>
              </NavLink>
            ))}
          </nav>
          <Button variant="filled" icon="upload" onClick={() => setShowImport(true)}>
            Import
          </Button>
          <IconButton
            icon={dark ? 'light_mode' : 'dark_mode'}
            label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={toggleDark}
          />
        </div>
      </header>
      {showImport && (
        <Suspense fallback={null}>
          <ImportModal onClose={() => setShowImport(false)} />
        </Suspense>
      )}
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Suspense fallback={<CardGridSkeleton view="grid" count={12} />}>
          <Routes>
            <Route path="/" element={<LibraryPage />} />
            <Route path="/characters/:id" element={<CharacterDetailPage />} />
            <Route path="/characters/:id/chats/:chatId" element={<ChatViewPage />} />
            <Route path="/lorebooks" element={<LorebooksPage />} />
            <Route path="/lorebooks/:id" element={<LorebookDetailPage />} />
            <Route path="/personas" element={<PersonasPage />} />
            <Route path="/personas/new" element={<PersonaEditorPage />} />
            <Route path="/personas/:id" element={<PersonaEditorPage />} />
            <Route path="/imports" element={<ImportsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}
