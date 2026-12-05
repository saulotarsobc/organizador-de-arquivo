import { randomUUID } from "node:crypto";
import { withAccountsConfig } from "./config";
import {
  isPaymentMonth,
  listReceiptDocuments,
  receiptPath,
  withCopiedReceipts,
} from "./payment-receipts";

export interface RecurringBillDraft {
  description: string;
  startMonth: string;
  endMonth: string;
  day?: number;
  amountCents?: number;
}

export interface RecurringBill extends RecurringBillDraft {
  id: string;
}

export interface PaymentReceipt {
  month: string;
  name: string;
}

export interface PaymentSettlement {
  billId: string;
  month: string;
  paidAt: string;
  receipts: PaymentReceipt[];
}

export interface MonthlyPayment {
  bill: RecurringBill;
  month: string;
  dueDate: string | null;
  settlement: PaymentSettlement | null;
}

export async function createRecurringBill(
  root: string,
  draft: RecurringBillDraft,
) {
  const description =
    typeof draft?.description === "string" ? draft.description.trim() : "";
  if (!description || description.length > 250)
    throw new Error("Informe a descrição da dívida (até 250 caracteres).");
  const { startMonth, endMonth, day, amountCents } = draft;
  if (
    !isPaymentMonth(startMonth) ||
    !isPaymentMonth(endMonth) ||
    startMonth > endMonth
  )
    throw new Error(
      "Informe um período válido. O mês final não pode ser anterior ao inicial.",
    );
  if (day !== undefined && (!Number.isInteger(day) || day < 1 || day > 31))
    throw new Error("Informe um dia de pagamento entre 1 e 31.");
  if (
    amountCents !== undefined &&
    (!Number.isSafeInteger(amountCents) || amountCents < 0)
  )
    throw new Error("Informe um valor a pagar válido.");
  return withAccountsConfig(root, async ({ payments: ledger }, save) => {
    const bill: RecurringBill = {
      id: randomUUID(),
      description,
      startMonth,
      endMonth,
      ...(day !== undefined && { day }),
      ...(amountCents !== undefined && { amountCents }),
    };
    ledger.bills.push(bill);
    await save();
    return bill;
  });
}

export async function removeRecurringBill(
  root: string,
  billId: string,
): Promise<void> {
  await withAccountsConfig(root, async ({ payments: ledger }, save) => {
    const index = ledger.bills.findIndex(({ id }) => id === billId);
    if (index === -1) throw new Error("Conta recorrente não encontrada.");
    if (ledger.settlements.some((entry) => entry.billId === billId)) {
      throw new Error(
        "Esta conta já tem pagamento fechado. A remoção foi bloqueada para preservar o histórico e os comprovantes.",
      );
    }
    ledger.bills.splice(index, 1);
    await save();
  });
}

function includesMonth(bill: RecurringBill, month: string) {
  return bill.startMonth <= month && month <= bill.endMonth;
}

export async function listMonthlyPayments(
  root: string,
  month: string,
): Promise<MonthlyPayment[]> {
  if (!isPaymentMonth(month)) throw new Error("Informe um mês válido.");
  const { bills, settlements } = await withAccountsConfig(
    root,
    ({ payments }) => payments,
  );
  const byBill = new Map(
    settlements
      .filter((settlement) => settlement.month === month)
      .map((settlement) => [settlement.billId, settlement]),
  );
  const lastDay = new Date(`${month}-01T00:00:00Z`);
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  return bills
    .filter((bill) => includesMonth(bill, month))
    .map((bill) => ({
      bill,
      month,
      dueDate:
        bill.day === undefined
          ? null
          : `${month}-${String(Math.min(bill.day, lastDay.getUTCDate())).padStart(2, "0")}`,
      settlement: byBill.get(bill.id) ?? null,
    }))
    .sort(
      (a, b) =>
        Number(a.dueDate === null) - Number(b.dueDate === null) ||
        (a.dueDate ?? "").localeCompare(b.dueDate ?? "") ||
        a.bill.description.localeCompare(b.bill.description, "pt-BR"),
    );
}

export async function settlePayment(
  root: string,
  billId: string,
  month: string,
  linked: PaymentReceipt[],
  sources: string[],
): Promise<PaymentSettlement> {
  if (!isPaymentMonth(month)) throw new Error("Informe um mês válido.");
  if (!Array.isArray(linked) || (!linked.length && !sources.length))
    throw new Error("Anexe ou vincule pelo menos um comprovante.");
  return withAccountsConfig(root, async ({ payments: ledger }, save) => {
    const bill = ledger.bills.find(({ id }) => id === billId);
    if (!bill || !includesMonth(bill, month))
      throw new Error("Pagamento não encontrado para este mês.");
    if (
      ledger.settlements.some(
        (entry) => entry.billId === billId && entry.month === month,
      )
    )
      throw new Error("Este pagamento já foi fechado.");

    const available = new Map<string, Set<string>>();
    const receipts = new Map<string, PaymentReceipt>();
    for (const receipt of linked) {
      if (!isPaymentMonth(receipt?.month) || typeof receipt.name !== "string")
        throw new Error("Um comprovante vinculado não está disponível.");
      if (!available.has(receipt.month)) {
        const documents = await listReceiptDocuments(root, receipt.month);
        available.set(
          receipt.month,
          new Set(documents.map(({ name }) => name)),
        );
      }
      if (!available.get(receipt.month)?.has(receipt.name))
        throw new Error(`O comprovante “${receipt.name}” não está disponível.`);
      receipts.set(`${receipt.month}/${receipt.name}`, {
        month: receipt.month,
        name: receipt.name,
      });
    }

    return withCopiedReceipts(root, month, sources, async (names) => {
      const settlement = {
        billId,
        month,
        paidAt: new Date().toISOString(),
        receipts: [
          ...receipts.values(),
          ...names.map((name) => ({ month, name })),
        ],
      };
      ledger.settlements.push(settlement);
      await save();
      return settlement;
    });
  });
}

export async function resolvePaymentReceipt(
  root: string,
  billId: string,
  month: string,
  index: number,
) {
  if (!Number.isInteger(index) || index < 0)
    throw new Error("Comprovante não encontrado.");
  const { settlements } = await withAccountsConfig(
    root,
    ({ payments }) => payments,
  );
  const receipt = settlements.find(
    (entry) => entry.billId === billId && entry.month === month,
  )?.receipts[index];
  if (!receipt) throw new Error("Comprovante não encontrado.");
  return receiptPath(root, receipt.month, receipt.name);
}
