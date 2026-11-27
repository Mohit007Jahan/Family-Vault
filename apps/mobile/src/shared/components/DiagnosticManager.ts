export interface CapturedError {
  id: string;
  title: string;
  message: string;
  stack?: string;
  context?: string;
  timestamp: number;
}

type ErrorListener = (errors: CapturedError[]) => void;

class DiagnosticManager {
  private errors: CapturedError[] = [];
  private listeners: ErrorListener[] = [];
  private initialized = false;

  init() {
    if (this.initialized) return;
    this.initialized = true;

    // Hook into React Native global ErrorUtils to catch real uncaught exceptions
    const globalHandler = (globalThis as any).ErrorUtils;
    if (globalHandler && typeof globalHandler.getGlobalHandler === 'function') {
      const prevHandler = globalHandler.getGlobalHandler();
      globalHandler.setGlobalHandler((error: any, isFatal?: boolean) => {
        this.recordError(
          isFatal ? 'Fatal JavaScript Exception' : 'JavaScript Runtime Error',
          error?.message || String(error),
          error?.stack || '',
          'Global Error Handler'
        );
        if (typeof prevHandler === 'function') {
          try {
            prevHandler(error, isFatal);
          } catch {}
        }
      });
    }

    // Hook into global promise rejection tracking
    try {
      const g = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
      if (g && typeof g.addEventListener === 'function') {
        g.addEventListener('unhandledrejection', (event: any) => {
          this.recordError(
            'Unhandled Promise Rejection',
            event?.reason?.message || String(event?.reason || 'Unknown rejection'),
            event?.reason?.stack || '',
            'Async Promise Tracker'
          );
        });
      }
    } catch {}
  }

  recordError(title: string, message: string, stack?: string, context?: string) {
    const err: CapturedError = {
      id: `err-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title,
      message,
      stack,
      context,
      timestamp: Date.now(),
    };
    this.errors = [err, ...this.errors].slice(0, 50); // Keep last 50
    this.notify();
  }

  static report(error: Error | string, isFatal = false, context = '') {
    const title = isFatal ? 'Fatal Crash Detected' : 'Runtime Exception Captured';
    const message = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : '';
    diagnosticManager.recordError(title, message, stack, context);
  }

  getErrors(): CapturedError[] {
    return this.errors;
  }

  clearErrors() {
    this.errors = [];
    this.notify();
  }

  dismissError(id: string) {
    this.errors = this.errors.filter(e => e.id !== id);
    this.notify();
  }

  subscribe(listener: ErrorListener): () => void {
    this.listeners.push(listener);
    listener(this.errors);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private openListeners: Array<() => void> = [];

  openInspector() {
    for (const l of this.openListeners) {
      try {
        l();
      } catch {}
    }
  }

  onOpenInspector(listener: () => void): () => void {
    this.openListeners.push(listener);
    return () => {
      this.openListeners = this.openListeners.filter(l => l !== listener);
    };
  }

  private notify() {
    for (const l of this.listeners) {
      try {
        l(this.errors);
      } catch {}
    }
  }
}

export const diagnosticManager = new DiagnosticManager();
export { DiagnosticManager };
