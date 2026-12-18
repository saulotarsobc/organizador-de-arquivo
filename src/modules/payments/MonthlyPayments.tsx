import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Menu,
  Modal,
  ScrollArea,
  Stack,
  Table,
  Text,
} from "@mantine/core";
import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconCalendarDollar,
  IconDots,
  IconPaperclip,
  IconPlus,
} from "@tabler/icons-react";
import { useState } from "react";
import type { MonthlyPayment } from "../../../backend/accounts/recurring-payments";
import { MonthlyProgressButton } from "../accounts/MonthlyProgressButton";
import { displayAmount, displayMonth, paymentError } from "./format";
import { RecurringBillForm } from "./RecurringBillForm";
import { SettlePaymentForm } from "./SettlePaymentForm";
import type { PaymentsList } from "./useMonthlyPayments";

type View =
  | { kind: "list" | "create" }
  | { kind: "settle" | "edit" | "reopen" | "remove"; payment: MonthlyPayment };

export function MonthlyPaymentsButton({
  rows,
  onClick,
}: {
  rows?: MonthlyPayment[];
  onClick: () => void;
}) {
  const total = rows?.length ?? 0;
  const resolved =
    rows?.filter(({ settlement }) => settlement !== null).length ?? 0;
  const label = !rows
    ? "Contas a pagar"
    : total === 0
      ? "Contas a pagar, nenhuma conta prevista"
      : total === 1
        ? `Contas a pagar, ${resolved} de 1 conta paga`
        : `Contas a pagar, ${resolved} de ${total} contas pagas`;

  return (
    <MonthlyProgressButton
      label={label}
      icon={<IconCalendarDollar size={16} aria-hidden="true" />}
      progress={total > 0 ? { resolved, total } : undefined}
      onClick={onClick}
    />
  );
}

function PaymentsTable({
  rows,
  onSettle,
  onEdit,
  onReopen,
  onOpen,
  onRemove,
}: {
  rows: MonthlyPayment[];
  onSettle: (payment: MonthlyPayment) => void;
  onEdit: (payment: MonthlyPayment) => void;
  onReopen: (payment: MonthlyPayment) => void;
  onOpen: (payment: MonthlyPayment, index: number) => void;
  onRemove: (payment: MonthlyPayment) => void;
}) {
  return (
    <Table.ScrollContainer
      minWidth="44rem"
      type="native"
      style={{ contain: "inline-size" }}
    >
      <Table verticalSpacing="sm" highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th miw="11rem">Descrição</Table.Th>
            <Table.Th>Vencimento</Table.Th>
            <Table.Th ta="right" style={{ whiteSpace: "nowrap" }}>
              Valor a pagar
            </Table.Th>
            <Table.Th>Situação</Table.Th>
            <Table.Th w="15rem">Pagamento</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((payment) => (
            <Table.Tr key={payment.bill.id}>
              <Table.Td style={{ overflowWrap: "anywhere", maxWidth: "24rem" }}>
                <Text size="sm" fw={600}>
                  {payment.bill.description}
                </Text>
                <Text size="xs" c="dimmed">
                  {displayMonth(payment.bill.startMonth)} a{" "}
                  {displayMonth(payment.bill.endMonth)}
                </Text>
              </Table.Td>
              <Table.Td style={{ whiteSpace: "nowrap" }}>
                {payment.dueDate?.split("-").reverse().join("/") ?? "—"}
              </Table.Td>
              <Table.Td ta="right" style={{ whiteSpace: "nowrap" }}>
                {payment.bill.amountCents === undefined
                  ? "—"
                  : displayAmount(payment.bill.amountCents)}
              </Table.Td>
              <Table.Td>
                <Badge
                  color={payment.settlement ? "green" : "gray"}
                  variant="outline"
                  w="max-content"
                >
                  {payment.settlement ? "Pago" : "Pendente"}
                </Badge>
              </Table.Td>
              <Table.Td style={{ overflowWrap: "anywhere", maxWidth: "18rem" }}>
                {payment.settlement ? (
                  <Group gap="xs" wrap="nowrap">
                    <Stack gap="xs" style={{ flex: 1, minWidth: 0 }}>
                      {payment.settlement.receipts.map(
                        ({ name, month, missing }, index) => (
                          <div key={index}>
                            {missing ? (
                              <Text size="sm">{name}</Text>
                            ) : (
                              <Anchor
                                component="button"
                                type="button"
                                size="sm"
                                ta="left"
                                onClick={() => onOpen(payment, index)}
                              >
                                {name}
                              </Anchor>
                            )}
                            {month !== payment.month && (
                              <Text size="xs" c="dimmed">
                                {displayMonth(month)}
                              </Text>
                            )}
                            {missing && (
                              <Anchor
                                component="button"
                                type="button"
                                size="xs"
                                c="orange"
                                aria-label={`Corrigir vínculo de ${name}`}
                                onClick={() => onEdit(payment)}
                              >
                                <Group component="span" gap={4} wrap="nowrap">
                                  <IconAlertTriangle size={14} aria-hidden />
                                  Indisponível
                                </Group>
                              </Anchor>
                            )}
                          </div>
                        ),
                      )}
                    </Stack>
                    <Menu position="bottom-end" shadow="md" withinPortal>
                      <Menu.Target>
                        <ActionIcon
                          variant="subtle"
                          color="gray"
                          aria-label={`Ações do pagamento de ${payment.bill.description}`}
                        >
                          <IconDots size={18} />
                        </ActionIcon>
                      </Menu.Target>
                      <Menu.Dropdown>
                        <Menu.Item
                          leftSection={<IconPaperclip size={16} />}
                          onClick={() => onEdit(payment)}
                        >
                          Editar comprovantes
                        </Menu.Item>
                        <Menu.Item
                          leftSection={<IconArrowBackUp size={16} />}
                          onClick={() => onReopen(payment)}
                        >
                          Reabrir pagamento
                        </Menu.Item>
                      </Menu.Dropdown>
                    </Menu>
                  </Group>
                ) : (
                  <Group gap="xs" wrap="nowrap">
                    <Button
                      size="xs"
                      variant="default"
                      aria-label="Fechar pagamento"
                      onClick={() => onSettle(payment)}
                    >
                      Fechar
                    </Button>
                    {!payment.reopenedReceipts && (
                      <Button
                        size="xs"
                        color="red"
                        variant="subtle"
                        onClick={() => onRemove(payment)}
                      >
                        Remover
                      </Button>
                    )}
                  </Group>
                )}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

export function MonthlyPaymentsDialog({
  month,
  label,
  currentList,
  reload,
  onClose,
  onSettled,
}: {
  month: string;
  label: string;
  currentList?: PaymentsList;
  reload: () => void;
  onClose: () => void;
  onSettled: () => void;
}) {
  const [view, setView] = useState<View>({ kind: "list" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();

  async function openReceipt(payment: MonthlyPayment, index: number) {
    setError(undefined);
    try {
      const name = await window.ipcRenderer.invoke<string>(
        "payments:open-receipt",
        payment.bill.id,
        payment.month,
        index,
      );
      if (name !== payment.settlement?.receipts[index]?.name) reload();
    } catch (error) {
      setError(paymentError(error));
    }
  }

  function show(next: View) {
    setError(undefined);
    setNotice(undefined);
    setView(next);
  }

  function back() {
    show({ kind: "list" });
  }

  async function confirm(payment: MonthlyPayment, action: "remove" | "reopen") {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      if (action === "reopen")
        await window.ipcRenderer.reopenPayment(payment.bill.id, payment.month);
      else await window.ipcRenderer.invoke("payments:remove", payment.bill.id);
      back();
      setNotice(
        action === "reopen"
          ? "Pagamento reaberto."
          : "Conta recorrente removida.",
      );
      reload();
    } catch (error) {
      setError(paymentError(error));
    } finally {
      setBusy(false);
    }
  }

  function renderContent() {
    if (view.kind === "create") {
      return (
        <RecurringBillForm
          month={month}
          onClose={back}
          onBusyChange={setBusy}
          onSaved={(bill) => {
            back();
            setNotice(
              bill.startMonth <= month && month <= bill.endMonth
                ? "Conta recorrente cadastrada."
                : `Conta recorrente cadastrada para ${displayMonth(bill.startMonth)} a ${displayMonth(bill.endMonth)}.`,
            );
            reload();
          }}
        />
      );
    }
    if (view.kind === "settle" || view.kind === "edit") {
      const editing = view.kind === "edit";
      return (
        <SettlePaymentForm
          payment={view.payment}
          editing={editing}
          onClose={back}
          onBusyChange={setBusy}
          onSaved={() => {
            back();
            setNotice(
              editing
                ? "Comprovantes atualizados."
                : "Pagamento fechado com os comprovantes vinculados.",
            );
            onSettled();
            reload();
          }}
        />
      );
    }
    if (view.kind === "remove" || view.kind === "reopen") {
      const { payment, kind } = view;
      const reopening = kind === "reopen";
      return (
        <Stack>
          <Text style={{ overflowWrap: "anywhere" }}>
            {reopening ? (
              <>
                O pagamento de <strong>{payment.bill.description}</strong> em{" "}
                {displayMonth(payment.month)} voltará a ficar pendente. Os
                comprovantes ficarão disponíveis ao fechar o pagamento de novo.
              </>
            ) : (
              <>
                Remover <strong>{payment.bill.description}</strong> de todos os
                meses da recorrência ({displayMonth(payment.bill.startMonth)} a{" "}
                {displayMonth(payment.bill.endMonth)})?
              </>
            )}
          </Text>
          {error && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button autoFocus variant="default" onClick={back} disabled={busy}>
              Cancelar
            </Button>
            <Button
              color={reopening ? undefined : "red"}
              onClick={() => void confirm(payment, kind)}
              loading={busy}
            >
              {reopening ? "Reabrir pagamento" : "Confirmar remoção"}
            </Button>
          </Group>
        </Stack>
      );
    }
    return (
      <Stack>
        <Group justify="space-between">
          <Text size="sm" c="dimmed">
            Vencimentos e comprovantes dos pagamentos deste mês.
          </Text>
          <Button
            size="xs"
            leftSection={<IconPlus size={16} />}
            autoFocus
            onClick={() => show({ kind: "create" })}
          >
            Nova conta recorrente
          </Button>
        </Group>
        {error && (
          <Alert color="red" role="alert">
            {error}
          </Alert>
        )}
        {notice && (
          <Alert color="green" role="status">
            {notice}
          </Alert>
        )}
        {!currentList ? (
          <Loader size="sm" aria-label="Carregando pagamentos" />
        ) : "error" in currentList ? (
          <Alert color="red" role="alert">
            <Stack gap="xs" align="flex-start">
              {currentList.error}
              <Button size="xs" variant="default" onClick={reload}>
                Recarregar pagamentos
              </Button>
            </Stack>
          </Alert>
        ) : currentList.rows.length ? (
          <PaymentsTable
            rows={currentList.rows}
            onSettle={(payment) => show({ kind: "settle", payment })}
            onEdit={(payment) => show({ kind: "edit", payment })}
            onReopen={(payment) => show({ kind: "reopen", payment })}
            onRemove={(payment) => show({ kind: "remove", payment })}
            onOpen={(payment, index) => void openReceipt(payment, index)}
          />
        ) : (
          <Text c="dimmed" size="sm">
            Nenhum pagamento previsto para este mês.
          </Text>
        )}
      </Stack>
    );
  }

  const title = {
    list: `Contas a pagar — ${label}`,
    create: "Cadastrar conta recorrente",
    settle: "Fechar pagamento",
    edit: "Editar comprovantes",
    reopen: "Reabrir pagamento",
    remove: "Remover conta recorrente",
  }[view.kind];

  return (
    <Modal
      opened
      title={title}
      size={view.kind === "list" ? "54rem" : "lg"}
      scrollAreaComponent={ScrollArea.Autosize}
      onClose={view.kind === "list" ? onClose : back}
      closeOnEscape={!busy}
      closeOnClickOutside={!busy && view.kind === "list"}
      withCloseButton={!busy}
      closeButtonProps={{
        "aria-label":
          view.kind === "list"
            ? "Fechar contas a pagar"
            : "Voltar para contas a pagar",
      }}
    >
      {renderContent()}
    </Modal>
  );
}
