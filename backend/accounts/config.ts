import { randomUUID } from "node:crypto";
import { lstat, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { checklistFilename, listPeriods, listServiceYears } from "./archive";
import {
  parseLegacyChecklist,
  parseLegacyModels,
  validateChecklist,
  validateModels,
  type ChecklistData,
  type ChecklistModel,
} from "./checklist-format";
import { isPaymentMonth } from "./payment-receipts";
import type { PaymentSettlement, RecurringBill } from "./recurring-payments";

const configFilename = ".config.json";
const modelsFilename = "Modelos de checklist.md";
const paymentsFilename = ".accounts-recurring-payments.json";
const pendingWrites = new Map<string, Promise<unknown>>();

interface PaymentLedger {
  bills: RecurringBill[];
  settlements: PaymentSettlement[];
}

interface AccountsConfig {
  version: 1;
  models: ChecklistModel[] | null;
  checklists: Record<string, Record<string, ChecklistData>>;
  payments: PaymentLedger;
  migrationPending?: true;
}

async function readText(file: string): Promise<string | null> {
  try {
    if (!(await lstat(file)).isFile()) {
      throw new Error(`Esperava um arquivo regular em “${file}”.`);
    }
    const bytes = await readFile(file);
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function validatePayments(ledger: PaymentLedger | null) {
  if (
    !Array.isArray(ledger?.bills) ||
    !Array.isArray(ledger?.settlements) ||
    !ledger.bills.every(
      (bill) =>
        typeof bill?.id === "string" &&
        typeof bill.description === "string" &&
        isPaymentMonth(bill.startMonth) &&
        isPaymentMonth(bill.endMonth) &&
        (bill.day === undefined ||
          (Number.isInteger(bill.day) && bill.day >= 1 && bill.day <= 31)) &&
        (bill.amountCents === undefined ||
          (Number.isSafeInteger(bill.amountCents) && bill.amountCents >= 0)),
    ) ||
    !ledger.settlements.every(
      (entry) =>
        typeof entry?.billId === "string" &&
        isPaymentMonth(entry.month) &&
        typeof entry.paidAt === "string" &&
        (entry.reopened === undefined || entry.reopened === true) &&
        Array.isArray(entry.receipts) &&
        entry.receipts.every(
          (receipt) =>
            isPaymentMonth(receipt?.month) &&
            typeof receipt.name === "string" &&
            (receipt.fingerprint === undefined ||
              (Number.isSafeInteger(receipt.fingerprint?.size) &&
                receipt.fingerprint.size >= 0 &&
                typeof receipt.fingerprint.sha256 === "string" &&
                /^[a-f0-9]{64}$/.test(receipt.fingerprint.sha256))),
        ),
    )
  ) {
    throw new Error("Não foi possível ler o cadastro de contas a pagar.");
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseConfig(content: string): AccountsConfig {
  const config = JSON.parse(content) as AccountsConfig;
  if (
    config?.version !== 1 ||
    !isObject(config.checklists) ||
    (config.migrationPending !== undefined && config.migrationPending !== true)
  ) {
    throw new Error("O arquivo .config.json está em um formato desconhecido.");
  }
  if (config.models !== null) validateModels(config.models);
  for (const [year, months] of Object.entries(config.checklists)) {
    if (!/^Ano de Serviço - \d{4}$/iu.test(year) || !isObject(months)) {
      throw new Error("Ano de serviço inválido no arquivo .config.json.");
    }
    for (const [month, checklist] of Object.entries(months)) {
      if (!isPaymentMonth(month)) {
        throw new Error("Mês inválido no arquivo .config.json.");
      }
      validateChecklist(checklist);
    }
  }
  validatePayments(config.payments);
  return config;
}

async function writeConfig(
  target: string,
  config: AccountsConfig,
  previous: string | null,
) {
  const temporary = `${target}.${randomUUID()}.tmp`;
  const content = `${JSON.stringify(config, null, 2)}\n`;
  try {
    await writeFile(temporary, content, { encoding: "utf8", flag: "wx" });
    if ((await readText(target)) !== previous) {
      throw new Error(
        "O arquivo .config.json mudou. Recarregue e tente novamente.",
      );
    }
    await rename(temporary, target);
    return content;
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}

async function readLegacy(root: string) {
  const files = new Map<string, string>();
  async function read(file: string) {
    const content = await readText(file);
    if (content !== null) files.set(file, content);
    return content;
  }

  const models = await read(path.join(root, modelsFilename));
  const payments = await read(path.join(root, paymentsFilename));
  const checklists: AccountsConfig["checklists"] = {};
  for (const { name: year } of await listServiceYears(root)) {
    for (const { name: month, kind } of await listPeriods(root, year)) {
      if (kind !== "month") continue;
      const content = await read(
        path.join(root, year, month, checklistFilename),
      );
      if (content !== null) {
        (checklists[year] ??= {})[month] = parseLegacyChecklist(content, month);
      }
    }
  }
  const ledger =
    payments === null ? null : (JSON.parse(payments) as PaymentLedger);
  if (payments !== null) validatePayments(ledger);
  return {
    files,
    models: models === null ? null : parseLegacyModels(models),
    payments: ledger,
    checklists,
  };
}

function migrationConflict() {
  return new Error(
    "Os dados legados divergem do .config.json. A migração foi interrompida.",
  );
}

async function openConfig(root: string, target: string) {
  let content = await readText(target);
  if (content !== null) {
    const config = parseConfig(content);
    if (!config.migrationPending) return { config, content };
  }

  const legacy = await readLegacy(root);
  if (content === null) {
    const imported: AccountsConfig = {
      version: 1,
      models: legacy.models,
      checklists: legacy.checklists,
      payments: legacy.payments ?? { bills: [], settlements: [] },
    };
    if (legacy.files.size) imported.migrationPending = true;
    content = await writeConfig(target, imported, null);
  }

  // Read back the committed data. On a retry, any remaining sources must match.
  if ((await readText(target)) !== content) throw migrationConflict();
  const config = parseConfig(content);
  if (!config.migrationPending) return { config, content };
  if (
    (legacy.models !== null &&
      !isDeepStrictEqual(legacy.models, config.models)) ||
    (legacy.payments !== null &&
      !isDeepStrictEqual(legacy.payments, config.payments))
  ) {
    throw migrationConflict();
  }
  for (const [year, months] of Object.entries(legacy.checklists)) {
    for (const [month, checklist] of Object.entries(months)) {
      if (!isDeepStrictEqual(checklist, config.checklists[year]?.[month])) {
        throw migrationConflict();
      }
    }
  }
  for (const [file, original] of legacy.files) {
    if ((await readText(file)) !== original) throw migrationConflict();
  }
  for (const [file, original] of legacy.files) {
    if (
      (await readText(target)) !== content ||
      (await readText(file)) !== original
    ) {
      throw migrationConflict();
    }
    await unlink(file);
  }
  delete config.migrationPending;
  return { config, content: await writeConfig(target, config, content) };
}

export async function withAccountsConfig<T>(
  root: string,
  operation: (
    config: AccountsConfig,
    save: () => Promise<void>,
  ) => T | Promise<T>,
): Promise<T> {
  const target = path.resolve(root, configFilename);
  const key = process.platform === "win32" ? target.toLowerCase() : target;
  const previous = pendingWrites.get(key) ?? Promise.resolve();
  const current = previous
    .catch(() => undefined)
    .then(async () => {
      const opened = await openConfig(path.dirname(target), target);
      return operation(opened.config, async () => {
        opened.content = await writeConfig(
          target,
          opened.config,
          opened.content,
        );
      });
    });
  pendingWrites.set(key, current);
  try {
    return await current;
  } finally {
    if (pendingWrites.get(key) === current) pendingWrites.delete(key);
  }
}
