import {
  Alert,
  Button,
  Group,
  SimpleGrid,
  Stack,
  TextInput,
} from "@mantine/core";
import { useState, type FormEvent } from "react";
import type {
  RecurringBill,
  RecurringBillDraft,
} from "../../../backend/accounts/recurring-payments";
import { paymentError } from "./format";
import { PaymentMonthPicker } from "./PaymentMonthPicker";

type Props = {
  month: string;
  onClose: () => void;
  onSaved: (bill: RecurringBill) => void;
  onBusyChange: (busy: boolean) => void;
};

export function RecurringBillForm({
  month,
  onClose,
  onSaved,
  onBusyChange,
}: Props) {
  const [startMonth, setStartMonth] = useState(month);
  const [endMonth, setEndMonth] = useState(month);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (endMonth < startMonth) {
      setError("O mês final não pode ser anterior ao inicial.");
      return;
    }
    const values = new FormData(event.currentTarget);
    const draft: RecurringBillDraft = {
      description: String(values.get("description") ?? ""),
      startMonth,
      endMonth,
      day: Number(values.get("day")),
    };
    setSaving(true);
    onBusyChange(true);
    setError(undefined);
    try {
      onSaved(
        await window.ipcRenderer.invoke<RecurringBill>(
          "payments:create",
          draft,
        ),
      );
    } catch (error) {
      setError(paymentError(error));
    } finally {
      setSaving(false);
      onBusyChange(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)}>
      <Stack>
        <TextInput
          autoFocus
          label="Descrição da dívida"
          name="description"
          placeholder="Ex.: Internet"
          maxLength={250}
          required
          disabled={saving}
        />
        <SimpleGrid cols={2}>
          <PaymentMonthPicker
            label="Mês inicial"
            value={startMonth}
            onChange={(month) => {
              setStartMonth(month);
              setError(undefined);
            }}
            required
            disabled={saving}
          />
          <PaymentMonthPicker
            label="Mês final"
            minMonth={startMonth}
            value={endMonth}
            onChange={(month) => {
              setEndMonth(month);
              setError(undefined);
            }}
            required
            disabled={saving}
          />
        </SimpleGrid>
        <TextInput
          type="number"
          label="Dia do pagamento"
          name="day"
          min={1}
          max={31}
          step={1}
          required
          disabled={saving}
          description="Se o mês tiver menos dias, o vencimento ficará no último dia do mês."
        />
        {error && (
          <Alert role="alert" color="red">
            {error}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button
            type="button"
            variant="default"
            onClick={onClose}
            disabled={saving}
          >
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            Cadastrar conta
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
