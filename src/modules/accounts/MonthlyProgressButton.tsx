import { ActionIcon, Tooltip } from "@mantine/core";
import type { ReactNode } from "react";

export function MonthlyProgressButton({
  label,
  icon,
  progress,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  progress?: { resolved: number; total: number };
  onClick: () => void;
}) {
  const complete = !!progress?.total && progress.resolved === progress.total;

  return (
    <Tooltip label={label} position="bottom" openDelay={1000}>
      <ActionIcon
        size={30}
        variant="default"
        className={progress ? "accounts-progress-action" : undefined}
        aria-label={label}
        onClick={onClick}
      >
        {icon}
        {progress && (
          <span
            className="accounts-progress-action-count"
            data-complete={complete || undefined}
            aria-hidden="true"
          >
            {progress.resolved}/{progress.total}
            <span className="accounts-progress-action-track">
              <span
                style={{
                  width: `${progress.total ? (100 * progress.resolved) / progress.total : 0}%`,
                }}
              />
            </span>
          </span>
        )}
      </ActionIcon>
    </Tooltip>
  );
}
