import {
  Alert,
  Button,
  Divider,
  Group,
  List,
  MultiSelect,
  Stack,
  Text,
} from "@mantine/core";
import { IconFilePlus } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import type { AccountsDocument } from "../../../backend/accounts/archive";
import type { PaymentReceipt } from "../../../backend/accounts/payment-receipts";
import type { MonthlyPayment } from "../../../backend/accounts/recurring-payments";
import { displayMonth, paymentError } from "./format";
import { PaymentMonthPicker } from "./PaymentMonthPicker";

type Selection = { id: string; files: string[] };
type DocumentResult = { month: string; names?: string[]; error?: string };

type Props = {
  payment: MonthlyPayment;
  editing: boolean;
  onClose: () => void;
  onSaved: () => void;
  onBusyChange: (busy: boolean) => void;
};

export function SettlePaymentForm({
  payment,
  editing,
  onClose,
  onSaved,
  onBusyChange,
}: Props) {
  const previous =
    payment.settlement?.receipts ?? payment.reopenedReceipts ?? [];
  const [month, setMonth] = useState(previous[0]?.month ?? payment.month);
  const [result, setResult] = useState<DocumentResult>();
  const [links, setLinks] = useState(() => {
    const names: Record<string, Set<string>> = {};
    for (const receipt of previous) {
      if (!receipt.missing)
        (names[receipt.month] ??= new Set()).add(receipt.name);
    }
    return Object.fromEntries(
      Object.entries(names).map(([month, files]) => [month, [...files]]),
    );
  });
  const [missing, setMissing] = useState(() =>
    previous.filter((receipt) => receipt.missing),
  );
  const [selection, setSelection] = useState<Selection>();
  const [choosing, setChoosing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const busy = choosing || saving;
  const docs = result?.month === month ? result : undefined;
  const selected: PaymentReceipt[] = Object.entries(links).flatMap(
    ([month, names]) => names.map((name) => ({ month, name })),
  );
  const otherMonths = selected.filter((receipt) => receipt.month !== month);

  useEffect(() => {
    if (!month) return;
    let active = true;
    void window.ipcRenderer
      .invoke<AccountsDocument[]>("payments:documents", month)
      .then(
        (documents) => {
          if (active)
            setResult({ month, names: documents.map(({ name }) => name) });
        },
        (error: unknown) => {
          if (active) setResult({ month, error: paymentError(error) });
        },
      );
    return () => {
      active = false;
    };
  }, [month]);

  useEffect(() => {
    if (!selection) return;
    return () => {
      void window.ipcRenderer
        .invoke("payments:cancel-receipts", selection.id)
        .catch(() => {});
    };
  }, [selection]);

  async function chooseFiles() {
    setChoosing(true);
    onBusyChange(true);
    setError(undefined);
    try {
      const next = await window.ipcRenderer.invoke<Selection | null>(
        "payments:choose-receipts",
      );
      if (next) setSelection(next);
    } catch (error) {
      setError(paymentError(error));
    } finally {
      setChoosing(false);
      onBusyChange(false);
    }
  }

  async function save() {
    setSaving(true);
    onBusyChange(true);
    setError(undefined);
    try {
      await window.ipcRenderer.savePaymentReceipts(
        editing,
        payment.bill.id,
        payment.month,
        selected,
        selection?.id,
      );
      onSaved();
    } catch (error) {
      setError(paymentError(error));
    } finally {
      setSaving(false);
      onBusyChange(false);
    }
  }

  return (
    <Stack>
      <div>
        <Text fw={600} style={{ overflowWrap: "anywhere" }}>
          {payment.bill.description} · {displayMonth(payment.month)}
        </Text>
        <Text size="sm" c="dimmed">
          Vincule pelo menos um comprovante deste pagamento. Você pode anexar
          novos arquivos ou selecionar os que já estão arquivados.
        </Text>
      </div>
      <div>
        <Text fw={500} size="sm" mb={6}>
          Novos comprovantes
        </Text>
        <Group gap="xs">
          <Button
            autoFocus
            variant="default"
            leftSection={<IconFilePlus size={16} />}
            onClick={() => void chooseFiles()}
            loading={choosing}
            disabled={saving}
          >
            {selection ? "Trocar arquivos selecionados" : "Selecionar arquivos"}
          </Button>
          {selection && (
            <Button
              variant="subtle"
              onClick={() => setSelection(undefined)}
              disabled={busy}
            >
              Limpar seleção
            </Button>
          )}
        </Group>
        {selection && (
          <List size="sm" mt="xs" style={{ overflowWrap: "anywhere" }}>
            {selection.files.map((name, index) => (
              <List.Item key={index}>{name}</List.Item>
            ))}
          </List>
        )}
      </div>
      <Divider />
      {!!missing.length && (
        <Alert color="yellow" role="status" title="Comprovantes indisponíveis">
          <Stack gap="xs">
            <Text size="sm">
              Desvincule os itens abaixo e selecione os arquivos corretos.
            </Text>
            {missing.map((receipt) => (
              <Group key={`${receipt.month}/${receipt.name}`} gap="xs">
                <Text size="sm" style={{ overflowWrap: "anywhere" }}>
                  {receipt.name} · {displayMonth(receipt.month)}
                </Text>
                <Button
                  size="compact-xs"
                  variant="default"
                  disabled={busy}
                  aria-label={`Desvincular ${receipt.name} de ${displayMonth(receipt.month)}`}
                  onClick={() =>
                    setMissing((items) =>
                      items.filter((item) => item !== receipt),
                    )
                  }
                >
                  Desvincular
                </Button>
              </Group>
            ))}
          </Stack>
        </Alert>
      )}
      <Stack gap="xs">
        <PaymentMonthPicker
          label="Mês dos arquivos existentes"
          value={month}
          onChange={setMonth}
          disabled={busy}
        />
        <MultiSelect
          label="Vincular comprovantes existentes"
          searchable
          clearable
          placeholder={
            month && !docs
              ? "Carregando arquivos…"
              : "Selecione um ou mais arquivos"
          }
          nothingFoundMessage="Nenhum arquivo encontrado"
          data={[...new Set([...(docs?.names ?? []), ...(links[month] ?? [])])]}
          value={links[month] ?? []}
          onChange={(names) =>
            setLinks((previous) => ({ ...previous, [month]: names }))
          }
          disabled={busy || !docs}
          error={docs?.error}
        />
        {!!otherMonths.length && (
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              Vínculos de outros meses
            </Text>
            {otherMonths.map((receipt) => (
              <Group key={`${receipt.month}/${receipt.name}`} gap="xs">
                <Text size="sm" style={{ overflowWrap: "anywhere" }}>
                  {receipt.name} · {displayMonth(receipt.month)}
                </Text>
                <Button
                  size="compact-xs"
                  variant="subtle"
                  disabled={busy}
                  aria-label={`Desvincular ${receipt.name} de ${displayMonth(receipt.month)}`}
                  onClick={() =>
                    setLinks((previous) => ({
                      ...previous,
                      [receipt.month]: previous[receipt.month].filter(
                        (name) => name !== receipt.name,
                      ),
                    }))
                  }
                >
                  Desvincular
                </Button>
              </Group>
            ))}
          </Stack>
        )}
      </Stack>
      {error && (
        <Alert role="alert" color="red">
          {error}
        </Alert>
      )}
      <Group justify="flex-end">
        <Button variant="default" onClick={onClose} disabled={busy}>
          Cancelar
        </Button>
        <Button
          onClick={() => void save()}
          loading={saving}
          disabled={
            choosing || !!missing.length || (!selected.length && !selection)
          }
        >
          {editing ? "Salvar comprovantes" : "Confirmar pagamento"}
        </Button>
      </Group>
    </Stack>
  );
}
