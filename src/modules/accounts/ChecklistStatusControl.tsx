import { FloatingIndicator } from "@mantine/core";
import { useId, useState } from "react";
import type { ChecklistStatus } from "../../../backend/accounts/checklist";
import classes from "./ChecklistStatusControl.module.css";

interface Props {
  label: string;
  value: ChecklistStatus;
  saving: boolean;
  onChange: (status: ChecklistStatus) => void;
}

export function ChecklistStatusControl({
  label,
  value,
  saving,
  onChange,
}: Props) {
  const name = useId();
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [pending, setPending] = useState<HTMLLabelElement | null>(null);
  const [checked, setChecked] = useState<HTMLLabelElement | null>(null);
  const [notApplicable, setNotApplicable] = useState<HTMLLabelElement | null>(
    null,
  );
  const targets = { pending, checked, "not-applicable": notApplicable };
  const options = [
    ["pending", "Pendente", setPending],
    ["checked", "Conferido", setChecked],
    ["not-applicable", "Não se aplica", setNotApplicable],
  ] as const;

  return (
    <div
      ref={setRoot}
      role="radiogroup"
      aria-label={label}
      aria-disabled={saving || undefined}
      className={classes.root}
      data-status={value}
    >
      <FloatingIndicator
        parent={root}
        target={targets[value]}
        className={classes.indicator}
        aria-hidden="true"
      />
      {options.map(([status, text, ref]) => (
        <label key={status} ref={ref} className={classes.option}>
          <input
            type="radio"
            name={name}
            value={status}
            checked={value === status}
            className={classes.input}
            onClick={(event) => {
              if (saving) event.preventDefault();
            }}
            onChange={() => {
              if (!saving) onChange(status);
            }}
          />
          <span className={classes.label}>{text}</span>
        </label>
      ))}
    </div>
  );
}
