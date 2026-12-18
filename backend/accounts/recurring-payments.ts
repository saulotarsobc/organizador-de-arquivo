import { randomUUID } from "node:crypto";
import { withAccountsConfig } from "./config";
import {
  createReceiptLookup,
  isPaymentMonth,
  withCopiedReceipts,
  type ListedPaymentReceipt,
  type PaymentReceipt,
  type TrackedPaymentReceipt,
} from "./payment-receipts";
import type { NameChange, RenameResult } from "./rename";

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

export interface PaymentSettlement {
  billId: string;
  month: string;
  paidAt: string;
  receipts: TrackedPaymentReceipt[];
  reopened?: true;
}

export interface MonthlyPayment {
  bill: RecurringBill;
  month: string;
  dueDate: string | null;
  settlement:
    | (Omit<PaymentSettlement, "receipts"> & {
        receipts: ListedPaymentReceipt[];
      })
    | null;
  reopenedReceipts?: ListedPaymentReceipt[];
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

type ReceiptLookup = ReturnType<typeof createReceiptLookup>;

async function trackLegacyReceipts(
  receipts: TrackedPaymentReceipt[],
  lookup: ReceiptLookup,
) {
  let changed = false;
  for (const receipt of receipts) {
    if (receipt.fingerprint) continue;
    const tracked = await lookup.track(receipt).catch(() => undefined);
    if (!tracked) continue;
    receipt.fingerprint = tracked.fingerprint;
    changed = true;
  }
  return changed;
}

export async function listMonthlyPayments(
  root: string,
  month: string,
): Promise<MonthlyPayment[]> {
  if (!isPaymentMonth(month)) throw new Error("Informe um mês válido.");
  const { bills, byBill } = await withAccountsConfig(
    root,
    async ({ payments: ledger }, save) => {
      const lookup = createReceiptLookup(root);
      let changed = await trackLegacyReceipts(
        ledger.settlements.flatMap(({ receipts }) => receipts),
        lookup,
      );
      const byBill = new Map<
        string,
        { settlement: PaymentSettlement; receipts: ListedPaymentReceipt[] }
      >();
      for (const settlement of ledger.settlements) {
        if (settlement.month !== month) continue;
        const receipts: ListedPaymentReceipt[] = [];
        for (const receipt of settlement.receipts) {
          const document = await lookup.find(receipt).catch(() => undefined);
          if (document && receipt.name !== document.name) {
            receipt.name = document.name;
            changed = true;
          }
          receipts.push({
            month: receipt.month,
            name: receipt.name,
            ...(!document && { missing: true as const }),
          });
        }
        byBill.set(settlement.billId, { settlement, receipts });
      }
      if (changed) await save();
      return { bills: ledger.bills, byBill };
    },
  );
  const lastDay = new Date(`${month}-01T00:00:00Z`);
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  return bills
    .filter((bill) => includesMonth(bill, month))
    .map((bill) => {
      const payment = byBill.get(bill.id);
      return {
        bill,
        month,
        dueDate:
          bill.day === undefined
            ? null
            : `${month}-${String(Math.min(bill.day, lastDay.getUTCDate())).padStart(2, "0")}`,
        settlement:
          payment && !payment.settlement.reopened
            ? { ...payment.settlement, receipts: payment.receipts }
            : null,
        ...(payment?.settlement.reopened && {
          reopenedReceipts: payment.receipts,
        }),
      };
    })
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
  mode: "settle" | "edit" = "settle",
): Promise<PaymentSettlement> {
  if (!isPaymentMonth(month)) throw new Error("Informe um mês válido.");
  if (!Array.isArray(linked) || (!linked.length && !sources.length))
    throw new Error("Anexe ou vincule pelo menos um comprovante.");
  return withAccountsConfig(root, async ({ payments: ledger }, save) => {
    const bill = ledger.bills.find(({ id }) => id === billId);
    if (!bill || !includesMonth(bill, month))
      throw new Error("Pagamento não encontrado para este mês.");
    const index = ledger.settlements.findIndex(
      (entry) => entry.billId === billId && entry.month === month,
    );
    const previous = ledger.settlements[index];
    const closed = previous !== undefined && !previous.reopened;
    if (mode === "settle" && closed)
      throw new Error("Este pagamento já foi fechado.");
    if (mode === "edit" && !closed)
      throw new Error(
        "Este pagamento está pendente. Feche o pagamento para vincular os comprovantes.",
      );

    const lookup = createReceiptLookup(root);
    const receipts = new Map<string, TrackedPaymentReceipt>();
    for (const receipt of linked) {
      if (!isPaymentMonth(receipt?.month) || typeof receipt.name !== "string")
        throw new Error("Um comprovante vinculado não está disponível.");
      const key = `${receipt.month}/${receipt.name}`;
      if (receipts.has(key)) continue;
      const tracked = await lookup.track(receipt);
      if (!tracked)
        throw new Error(`O comprovante “${receipt.name}” não está disponível.`);
      receipts.set(key, tracked);
    }

    return withCopiedReceipts(root, month, sources, async (names) => {
      const copied = createReceiptLookup(root);
      for (const name of names) {
        const tracked = await copied.track({ month, name });
        if (!tracked)
          throw new Error(`O comprovante “${name}” não está disponível.`);
        receipts.set(`${month}/${name}`, tracked);
      }
      const settlement = {
        billId,
        month,
        paidAt: mode === "edit" ? previous.paidAt : new Date().toISOString(),
        receipts: [...receipts.values()],
      };
      if (index === -1) ledger.settlements.push(settlement);
      else ledger.settlements[index] = settlement;
      await save();
      return settlement;
    });
  });
}

export async function reopenPayment(
  root: string,
  billId: string,
  month: string,
) {
  if (!isPaymentMonth(month)) throw new Error("Informe um mês válido.");
  await withAccountsConfig(root, async ({ payments: ledger }, save) => {
    const settlement = ledger.settlements.find(
      (entry) => entry.billId === billId && entry.month === month,
    );
    if (!settlement || settlement.reopened)
      throw new Error("Este pagamento já está pendente.");
    settlement.reopened = true;
    await save();
  });
}

export async function withRenamedPaymentReceipts(
  root: string,
  month: string,
  changes: NameChange[],
  rename: () => Promise<RenameResult>,
) {
  if (!changes.length) return rename();
  return withAccountsConfig(root, async ({ payments: ledger }, save) => {
    const receipts = ledger.settlements
      .flatMap((settlement) => settlement.receipts)
      .filter((receipt) => receipt.month === month);
    const lookup = createReceiptLookup(root);
    if (await trackLegacyReceipts(receipts, lookup)) await save();

    const sources = new Set(changes.map(({ source }) => source));
    const originalNames = new Map<TrackedPaymentReceipt, string>();
    for (const receipt of receipts) {
      const document = await lookup.find(receipt).catch(() => undefined);
      if (document && sources.has(document.name))
        originalNames.set(receipt, document.name);
    }

    const result = await rename();
    const renamed = new Map(
      result.changed.map(({ source, target }) => [source, target]),
    );
    let changed = false;
    for (const [receipt, original] of originalNames) {
      const name = renamed.get(original);
      if (!name || name === receipt.name) continue;
      receipt.name = name;
      changed = true;
    }
    if (changed) {
      try {
        await save();
      } catch {
        result.issues.push(
          "Os arquivos foram renomeados, mas houve uma falha ao salvar os novos nomes dos comprovantes. Atualize a lista de pagamentos.",
        );
      }
    }
    return result;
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
  return withAccountsConfig(root, async ({ payments: ledger }, save) => {
    const receipt = ledger.settlements.find(
      (entry) =>
        entry.billId === billId && entry.month === month && !entry.reopened,
    )?.receipts[index];
    if (!receipt) throw new Error("Comprovante não encontrado.");
    const lookup = createReceiptLookup(root);
    const tracked = await trackLegacyReceipts([receipt], lookup);
    const document = await lookup.find(receipt);
    if (!document)
      throw new Error(
        "O comprovante não está mais disponível no arquivo. Edite os comprovantes para vincular o arquivo correto.",
      );
    const renamed = document.name !== receipt.name;
    if (renamed) receipt.name = document.name;
    if (tracked || renamed) await save();
    if (!document.canOpen)
      throw new Error("Abra esse tipo de arquivo diretamente na pasta do mês.");
    return document.path;
  });
}
