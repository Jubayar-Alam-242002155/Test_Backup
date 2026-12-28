import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Icon } from './icons';

/**
 * Catches a crash while rendering a page, so the app shows what happened and a way out
 * instead of a blank screen. Reset by changing `resetKey` (the current path).
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) { return { error }; }

  override componentDidCatch(error: Error, info: ErrorInfo) { console.error('GitVault UI error:', error, info.componentStack); }

  override componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-[50vh] items-center justify-center p-6">
        <div className="w-full max-w-md glass rounded-card px-6 py-8 text-center" role="alert">
          <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-danger-soft text-danger-text"><Icon name="xCircle" className="h-5 w-5" /></span>
          <p className="mt-3 text-sm font-medium text-fg">This page could not be displayed</p>
          <p className="mt-1 text-[13px] text-muted">
            If you just updated GitVault, restart it (Ctrl+C, then <code className="rounded bg-sunken px-1">npm start</code>) so the server and the web app are the same version.
          </p>
          <p className="mt-2 break-words font-mono text-[12px] text-subtle">{this.state.error.message}</p>
          <button type="button" onClick={() => window.location.reload()}
            className="press mt-4 inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg bg-accent px-3.5 text-sm font-medium text-accent-fg">
            <Icon name="refresh" className="h-4 w-4" />Reload
          </button>
        </div>
      </div>
    );
  }
}
