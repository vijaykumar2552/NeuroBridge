import { Component, ReactNode } from 'react';

/** Keeps the menu usable when one screen fails, so communication stays reachable. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="nb-card max-w-xl p-6">
        <h2 className="text-xl font-bold">This screen stopped working</h2>
        <p className="nb-muted mt-2 text-sm leading-relaxed">
          Your messages and settings are still saved. Try the screen again, or choose another one in the menu.
        </p>
        <button type="button" className="nb-btn nb-btn-primary mt-4" onClick={() => this.setState({ failed: false })}>
          Try again
        </button>
      </div>
    );
  }
}
