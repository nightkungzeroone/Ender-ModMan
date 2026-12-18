import type { ReactNode } from "react";

interface WorkspaceHeaderProps {
  icon: ReactNode;
  title: string;
  badge?: ReactNode;
  subtitle?: string;
  actions?: ReactNode;
}

/**
 * Shared 60px top bar for all Workspace pages, aligned flush with Sidebar's 60px brand header.
 */
export function WorkspaceHeader({ icon, title, badge, subtitle, actions }: WorkspaceHeaderProps) {
  return (
    <header className="flex h-[60px] shrink-0 items-center justify-between gap-3 border-b border-ink-800 bg-ink-925/85 px-6 backdrop-blur-sm">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="shrink-0 text-ember-400" aria-hidden="true">
          {icon}
        </span>
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h1 className="truncate text-[15px] font-bold tracking-tight text-ink-100">{title}</h1>
          {badge}
          {subtitle && (
            <span className="hidden truncate text-xs text-ink-400 lg:inline">{subtitle}</span>
          )}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}
