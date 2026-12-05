import { MonthPickerInput } from "@mantine/dates";
import dayjs from "dayjs";
import "dayjs/locale/pt-br";

type Props = {
  label: string;
  value: string;
  onChange: (month: string) => void;
  minMonth?: string;
  required?: boolean;
  disabled?: boolean;
};

export function PaymentMonthPicker({
  label,
  value,
  onChange,
  minMonth,
  required,
  disabled,
}: Props) {
  return (
    <MonthPickerInput
      label={label}
      aria-label={label}
      locale="pt-br"
      valueFormat="MMMM [de] YYYY"
      value={`${value}-01`}
      minDate={minMonth ? `${minMonth}-01` : undefined}
      onChange={(date) => {
        if (date) onChange(date.slice(0, 7));
      }}
      getMonthControlProps={(date) => ({
        "aria-label": dayjs(date).locale("pt-br").format("MMMM [de] YYYY"),
      })}
      required={required}
      disabled={disabled}
    />
  );
}
