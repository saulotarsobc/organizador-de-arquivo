export type ChecklistStatus = "pending" | "checked" | "not-applicable";
export interface ChecklistModel {
  name: string;
  items: string[];
}
export interface ChecklistData {
  model: string;
  items: { label: string; status: ChecklistStatus }[];
}
export interface MonthlyChecklist extends ChecklistData {
  revision: string;
}
export interface ChecklistModels {
  models: ChecklistModel[];
  revision: string | null;
}

export const defaultModel: ChecklistModel = {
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

export function validateModels(models: ChecklistModel[]) {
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

export function isChecklistStatus(value: unknown): value is ChecklistStatus {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(statusPrefixes, value)
  );
}

export function validateChecklist(checklist: ChecklistData) {
  plainText(checklist?.model, 100);
  if (!Array.isArray(checklist.items) || !checklist.items.length) {
    throw new Error("O checklist mensal está em um formato desconhecido.");
  }
  for (const item of checklist.items) {
    plainText(item?.label, 240);
    if (!isChecklistStatus(item.status))
      throw new Error("Situação de checklist inválida.");
  }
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

export function parseLegacyModels(content: string): ChecklistModel[] {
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
  return validateModels(models);
}

export function parseLegacyChecklist(
  content: string,
  month: string,
): ChecklistData {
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
  };
}
