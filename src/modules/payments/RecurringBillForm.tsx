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
    const day = String(values.get("day") ?? "");
    const amount = String(values.get("amount") ?? "").trim();
    const draft: RecurringBillDraft = {
      description: String(values.get("description") ?? ""),
      startMonth,
      endMonth,
    };
    if (day) draft.day = Number(day);
    if (amount) {
      if (!/^\d+(?:[,.]\d{1,2})?$/.test(amount)) {
        setError("Informe o valor a pagar com até duas casas decimais.");
        return;
      }
      const [reais, centavos = ""] = amount.split(/[,.]/);
      draft.amountCents = Number(reais + centavos.padEnd(2, "0"));
    }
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
          label="Dia do pagamento (opcional)"
          name="day"
          min={1}
          max={31}
          step={1}
          disabled={saving}
          description="Se o mês tiver menos dias, o vencimento ficará no último dia do mês."
        />
        <TextInput
          label="Valor a pagar (opcional)"
          name="amount"
          inputMode="decimal"
          placeholder="Ex.: 125,50"
          leftSection="R$"
          disabled={saving}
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
