import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  public componentDidCatch(error: Error): void {
    console.error('[Karachi Streets ErrorBoundary]', error);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleRetry = () => {
    this.setState({ hasError: false, message: '' });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#0b0f14] p-6 text-[#e6dfd0]">
          <div className="w-full max-w-md border border-[#d9a429]/40 bg-[#14181f] p-6 shadow-2xl">
            <h1 className="text-lg font-bold tracking-wide text-[#e0aa28] uppercase">
              Karachi Streets — Display Error
            </h1>
            <p className="mt-2 text-sm text-[#c8c0b4] leading-relaxed">
              The game encountered a problem while starting or rendering. Your saved progress has not been erased.
            </p>
            <p className="mt-3 border border-white/10 bg-black/30 px-3 py-2 font-mono text-xs text-[#f87171] break-words">
              {this.state.message}
            </p>
            <div className="mt-5 flex gap-3">
              <button
                onClick={this.handleRetry}
                className="flex-1 border border-[#e0aa28]/60 bg-[#e0aa28]/15 px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#f7e3a8] hover:bg-[#e0aa28]/25 cursor-pointer"
              >
                Try Again
              </button>
              <button
                onClick={this.handleReload}
                className="flex-1 border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#e6dfd0] hover:bg-white/20 cursor-pointer"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
