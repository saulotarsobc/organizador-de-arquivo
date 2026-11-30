import { createHash, randomUUID } from "node:crypto";
import { lstat, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { checklistFilename, listPeriods } from "./archive";
const modelsFilename = "Modelos de checklist.md";

export type ChecklistStatus = "pending" | "checked" | "not-applicable";
export interface ChecklistModel {
  name: string;
  items: string[];
}
export interface MonthlyChecklist {
  model: string;
  items: { label: string; status: ChecklistStatus }[];
  revision: string;
}
export interface ChecklistModels {
  models: ChecklistModel[];
  revision: string | null;
}

export type ChecklistProgress =
  | { state: "linked"; resolved: number; total: number }
  | { state: "unlinked" | "unavailable" };

const defaultModel: ChecklistModel = {
  name: "Fechamento mensal de contas",
  items: [
    "Recibos de donativos (S-24)",
    "Recibos de depósito de donativos",
    "Recibos de gastos",
    "Extrato da conta bancária",
    "Extrato da conta de Betel",
    "Folha de remessa de envio para Betel",
    "Registro de Transferência de Fundos — Saída (TO-62)",
    "Folha de solicitação de fundos de Betel",
    "Registro de Transferência de Fundos — Entrada (TO-62)",
    "Folha de Contas (S-26)",
    "Relatório Mensal (S-30)",
    "Carta de agradecimento",
  ],
};

const statusPrefixes: Record<ChecklistStatus, string> = {
  pending: "- [ ] ",
  checked: "- [x] ",
  "not-applicable": "- **Não se aplica** — ",
};

const monthFormatter = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function monthTitle(month: string) {
  const label = monthFormatter.format(new Date(`${month}-01T00:00:00Z`));
  return `# Checklist de contas — ${label[0].toUpperCase()}${label.slice(1)}`;
}

function plainText(value: unknown, limit: number) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > limit ||
    /[\u2028\u2029]/u.test(value) ||
    Array.from(value).some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  ) {
    throw new Error("Preencha cada nome e item com texto em uma única linha.");
  }
  return value.trim();
}

function validateModels(models: ChecklistModel[]) {
  if (!Array.isArray(models) || !models.length || models.length > 50) {
    throw new Error("É necessário ter entre 1 e 50 modelos.");
  }
  const names = new Set<string>();
  return models.map((model) => {
    const name = plainText(model?.name, 100);
    const key = name.toLocaleLowerCase("pt-BR");
    if (names.has(key)) throw new Error("Já existe um modelo com esse nome.");
    names.add(key);
    if (
      !Array.isArray(model.items) ||
      !model.items.length ||
      model.items.length > 100
    ) {
      throw new Error("Cada modelo deve ter entre 1 e 100 itens.");
    }
    return { name, items: model.items.map((item) => plainText(item, 240)) };
  });
}

function escapeMarkdown(text: string) {
  return text.replace(/[\\`*_[\]<>~&#]/g, (character) => `\\${character}`);
}

function unescapeMarkdown(text: string) {
  return text.replace(/\\([\\`*_[\]<>~&#])/g, "$1");
}

function contentLines(content: string) {
  return content
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim());
}

function revisionOf(content: string) {
  return createHash("sha256").update(content).digest("hex");
}

async function readMarkdown(file: string) {
  try {
    const info = await lstat(file);
    if (!info.isFile() || info.size > 5 * 1024 * 1024) {
      throw new Error(
        "O arquivo de checklist não é um Markdown regular ou é grande demais.",
      );
    }
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

// Serialize writes within this app and check the saved revision before replacing.
let pendingWrite = Promise.resolve();
function serializeWrite<T>(operation: () => Promise<T>) {
  const result = pendingWrite.then(operation);
  pendingWrite = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function saveMarkdown(
  file: string,
  content: string,
  previous: string | null,
) {
  if (previous === null) {
    try {
      await writeFile(file, content, { encoding: "utf8", flag: "wx" });
    } catch (error) {
      if (
        error instanceof Error &&
        (error as NodeJS.ErrnoException).code === "EEXIST"
      ) {
        error.message = "O arquivo já existe. Recarregue antes de continuar.";
      }
      throw error;
    }
    return;
  }
  const temporary = path.join(
    path.dirname(file),
    `.accounts-checklist-${randomUUID()}.tmp`,
  );
  try {
    await writeFile(temporary, content, { encoding: "utf8", flag: "wx" });
    if ((await readMarkdown(file)) !== previous) {
      throw new Error(
        "O arquivo foi alterado fora desta tela. Recarregue antes de continuar.",
      );
    }
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}

function parseModels(content: string | null): ChecklistModels {
  if (content === null) return { models: [defaultModel], revision: null };
  const [title, ...lines] = contentLines(content);
  const models: ChecklistModel[] = [];
  for (const line of lines) {
    const current = models[models.length - 1];
    if (line.startsWith("## ")) {
      models.push({ name: unescapeMarkdown(line.slice(3)), items: [] });
    } else if (current && line.startsWith("- ")) {
      current.items.push(unescapeMarkdown(line.slice(2)));
    } else {
      throw new Error(
        "O arquivo de modelos está em um formato que o app não reconhece.",
      );
    }
  }
  if (title !== "# Modelos de checklist de contas") {
    throw new Error(
      "O arquivo de modelos está em um formato que o app não reconhece.",
    );
  }
  return { models: validateModels(models), revision: revisionOf(content) };
}

export async function loadModels(root: string) {
  return parseModels(await readMarkdown(path.join(root, modelsFilename)));
}

export function saveModels(
  root: string,
  models: ChecklistModel[],
  revision: string | null,
) {
  return serializeWrite(async () => {
    const file = path.join(root, modelsFilename);
    const previous = await readMarkdown(file);
    if (parseModels(previous).revision !== revision) {
      throw new Error("Os modelos mudaram. Recarregue antes de salvar.");
    }
    const content =
      [
        "# Modelos de checklist de contas",
        ...validateModels(models).map(({ name, items }) =>
          [
            `## ${escapeMarkdown(name)}`,
            "",
            ...items.map((item) => `- ${escapeMarkdown(item)}`),
          ].join("\n"),
        ),
      ].join("\n\n") + "\n";
    await saveMarkdown(file, content, previous);
    return parseModels(content);
  });
}

async function checklistPath(root: string, year: string, month: string) {
  const periods = await listPeriods(root, year);
  if (
    !periods.some((period) => period.name === month && period.kind === "month")
  ) {
    throw new Error("Esta pasta mensal não está disponível.");
  }
  return path.join(root, year, month, checklistFilename);
}

function parseChecklist(content: string, month: string): MonthlyChecklist {
  const [title, modelLine, ...lines] = contentLines(content);
  const formatError =
    "O arquivo 0000-checklist.md está em um formato que o app não reconhece.";
  if (
    title !== monthTitle(month) ||
    !modelLine?.startsWith("Modelo: ") ||
    !lines.length
  ) {
    throw new Error(formatError);
  }
  return {
    model: plainText(unescapeMarkdown(modelLine.slice(8)), 100),
    items: lines.map((line) => {
      const status = (Object.keys(statusPrefixes) as ChecklistStatus[]).find(
        (key) => line.startsWith(statusPrefixes[key]),
      );
      if (!status) throw new Error(formatError);
      const label = plainText(
        unescapeMarkdown(line.slice(statusPrefixes[status].length)),
        240,
      );
      return { label, status };
    }),
    revision: revisionOf(content),
  };
}

function formatChecklist(
  month: string,
  checklist: Omit<MonthlyChecklist, "revision">,
) {
  return [
    monthTitle(month),
    "",
    `Modelo: ${escapeMarkdown(checklist.model)}`,
    "",
    ...checklist.items.map(
      ({ label, status }) => statusPrefixes[status] + escapeMarkdown(label),
    ),
    "",
  ].join("\n");
}

export async function loadChecklist(root: string, year: string, month: string) {
  const content = await readMarkdown(await checklistPath(root, year, month));
  return content === null ? null : parseChecklist(content, month);
}

export async function loadYearChecklistProgress(
  root: string,
  year: string,
): Promise<Record<string, ChecklistProgress>> {
  const periods = await listPeriods(root, year);
  const months = periods.filter(({ kind }) => kind === "month");
  const entries = await Promise.all(
    months.map(async ({ name }): Promise<[string, ChecklistProgress]> => {
      try {
        const content = await readMarkdown(
          path.join(root, year, name, checklistFilename),
        );
        if (content === null) return [name, { state: "unlinked" }];
        const { items } = parseChecklist(content, name);
        return [
          name,
          {
            state: "linked",
            total: items.length,
            resolved: items.filter(({ status }) => status !== "pending").length,
          },
        ];
      } catch {
        return [name, { state: "unavailable" }];
      }
    }),
  );
  return Object.fromEntries(entries);
}

export function linkChecklist(
  root: string,
  year: string,
  month: string,
  modelName: string,
  revision: string | null,
  checklistRevision?: string,
) {
  return serializeWrite(async () => {
    const file = await checklistPath(root, year, month);
    const previous =
      checklistRevision === undefined
        ? null
        : await readChecklistForChange(file, month, checklistRevision);
    const catalog = await loadModels(root);
    if (catalog.revision !== revision)
      throw new Error("Os modelos mudaram. Recarregue para escolher o modelo.");
    const model = catalog.models.find((entry) => entry.name === modelName);
    if (!model) throw new Error("Este modelo não está disponível.");
    const content = formatChecklist(month, {
      model: model.name,
      items: model.items.map((label) => ({ label, status: "pending" })),
    });
    await saveMarkdown(file, content, previous);
    return parseChecklist(content, month);
  });
}

async function readChecklistForChange(
  file: string,
  month: string,
  revision: string,
) {
  const previous = await readMarkdown(file);
  if (
    previous === null ||
    parseChecklist(previous, month).revision !== revision
  )
    throw new Error("O checklist mudou. Recarregue antes de continuar.");
  return previous;
}

export function unlinkChecklist(
  root: string,
  year: string,
  month: string,
  revision: string,
) {
  return serializeWrite(async () => {
    const file = await checklistPath(root, year, month);
    await readChecklistForChange(file, month, revision);
    await unlink(file);
    return null;
  });
}

export function updateChecklist(
  root: string,
  year: string,
  month: string,
  revision: string,
  index: number,
  status: ChecklistStatus,
) {
  return serializeWrite(async () => {
    const file = await checklistPath(root, year, month);
    const previous = await readMarkdown(file);
    if (previous === null)
      throw new Error("O checklist não está mais disponível.");
    const checklist = parseChecklist(previous, month);
    if (checklist.revision !== revision)
      throw new Error("O checklist mudou. Recarregue antes de marcar um item.");
    if (
      !Number.isInteger(index) ||
      !checklist.items[index] ||
      typeof status !== "string" ||
      !Object.prototype.hasOwnProperty.call(statusPrefixes, status)
    ) {
      throw new Error("Item ou situação inválida.");
    }
    if (checklist.items[index].status === status) return checklist;
    checklist.items[index].status = status;
    const content = formatChecklist(month, checklist);
    await saveMarkdown(file, content, previous);
    return parseChecklist(content, month);
  });
}
