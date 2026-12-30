'use client';

import { Component, Suspense, use, useState, type ComponentProps, type ReactNode } from 'react';
import type PostPreviewComponent from './post-preview.tsx';

type PreviewProps = ComponentProps<typeof PostPreviewComponent>;

// The site's Markdown renderer, loaded the first time Preview opens (design.md §6). One
// import per try, kept outside render: a failed import stays failed, so Try again starts a
// new one.
const tries = new Map<number, Promise<{ default: typeof PostPreviewComponent }>>();
function load(attempt: number) {
  let loading = tries.get(attempt);
  if (loading === undefined) {
    loading = import('./post-preview.tsx');
    tries.set(attempt, loading);
  }
  return loading;
}

function LoadedPreview({ attempt, ...props }: Readonly<PreviewProps & { attempt: number }>) {
  const { default: PostPreview } = use(load(attempt));
  return <PostPreview {...props} />;
}

interface BoundaryProps {
  children: ReactNode;
  onRetry: () => void;
}

/**
 * Catches a renderer that can't load (a lost connection, a new deployment) so that only the
 * preview says so, and the editor with its unsaved text stays (third code review).
 */
class PreviewBoundary extends Component<BoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return <>{this.props.children}</>;
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 py-6 text-muted-foreground">
        <p>Preview couldn’t load.</p>
        <button
          type="button"
          className="min-h-11 cursor-pointer rounded-lg px-3 font-semibold text-foreground underline"
          onClick={() => {
            this.setState({ failed: false });
            this.props.onRetry();
          }}
        >
          Try again
        </button>
      </div>
    );
  }
}

/** The preview, loaded on first use, with its own error state. */
export function PreviewLoader(props: Readonly<PreviewProps>) {
  const [attempt, setAttempt] = useState(0);
  return (
    <PreviewBoundary onRetry={() => setAttempt((count) => count + 1)}>
      <Suspense fallback={null}>
        <LoadedPreview attempt={attempt} {...props} />
      </Suspense>
    </PreviewBoundary>
  );
}
