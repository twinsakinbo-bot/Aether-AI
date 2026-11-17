import { AppSidebar } from './AppSidebar';
import { AppTopBar } from './AppTopBar';
import { SearchableModel } from './ModelSearch';

/**
 * The shell the application pages render inside.
 *
 * Scopes surface, border, and text tokens via `aether-app` to pure neutral
 * Graphite so telemetry, charts, and active conversations carry the color.
 */
export function AppShell({
  children,
  models = [],
  fill = true,
}: {
  children: React.ReactNode;
  /** The models the command palette searches. */
  models?: SearchableModel[];
  /**
   * Whether the page fills the window and scrolls inside itself.
   *
   * A page with a composer at the bottom wants this: the composer stays put
   * and the conversation scrolls above it. A page of reading does not.
   */
  fill?: boolean;
}) {
  return (
    <div
      className={`aether-app relative flex ${fill ? 'h-dvh overflow-hidden' : 'min-h-screen'}`}
      style={{ background: 'var(--bg-main)', color: 'var(--text-primary)' }}
    >
      <AppSidebar />

      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        <AppTopBar models={models} />
        <main className={`flex-1 min-h-0 flex flex-col ${fill ? 'overflow-hidden pb-16 md:pb-0' : ''}`}>
          {children}
        </main>
      </div>
    </div>
  );
}
