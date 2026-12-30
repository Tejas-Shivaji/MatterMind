import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

interface Props {
  children: React.ReactNode;
  onRetry?: () => void;
}

export class ModelErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unable to initialize 3D WebGL model viewport.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full min-h-[340px] flex-col items-center justify-center rounded-xl border border-rose-500/30 bg-rose-950/15 p-6 text-center">
          <AlertTriangle className="h-8 w-8 text-rose-400" />
          <h3 className="mt-3 font-display text-base font-semibold text-slate-100">
            3D Viewport Render Error
          </h3>
          <p className="mt-1 max-w-md text-xs text-slate-400">{this.state.errorMessage}</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, errorMessage: '' });
              this.props.onRetry?.();
            }}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry Viewport
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
