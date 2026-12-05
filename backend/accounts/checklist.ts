import { createHash } from "node:crypto";
import { listPeriods } from "./archive";
import {
  defaultModel,
  isChecklistStatus,
  validateModels,
  type ChecklistData,
  type ChecklistModel,
  type ChecklistModels,
  type ChecklistStatus,
  type MonthlyChecklist,
} from "./checklist-format";
import { withAccountsConfig } from "./config";

export type {
  ChecklistModel,
  ChecklistModels,
  ChecklistStatus,
  MonthlyChecklist,
} from "./checklist-format";

export type ChecklistProgress =
  | { state: "linked"; resolved: number; total: number }
  | { state: "unlinked" | "unavailable" };

function revisionOf(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function modelCatalog(models: ChecklistModel[] | null): ChecklistModels {
  return models === null
    ? { models: [defaultModel], revision: null }
    : { models, revision: revisionOf(models) };
}

function monthlyChecklist(checklist: ChecklistData): MonthlyChecklist {
  return { ...checklist, revision: revisionOf(checklist) };
}

async function requireMonth(root: string, year: string, month: string) {
  const periods = await listPeriods(root, year);
  if (
    !periods.some((period) => period.name === month && period.kind === "month")
  ) {
    throw new Error("Esta pasta mensal não está disponível.");
  }
}

export function loadModels(root: string) {
  return withAccountsConfig(root, ({ models }) => modelCatalog(models));
}

export function saveModels(
  root: string,
  models: ChecklistModel[],
  revision: string | null,
) {
  return withAccountsConfig(root, async (config, save) => {
    if (modelCatalog(config.models).revision !== revision) {
      throw new Error("Os modelos mudaram. Recarregue antes de salvar.");
    }
    config.models = validateModels(models);
    await save();
    return modelCatalog(config.models);
  });
}

export async function loadChecklist(root: string, year: string, month: string) {
  await requireMonth(root, year, month);
  return withAccountsConfig(root, ({ checklists }) => {
    const checklist = checklists[year]?.[month];
    return checklist === undefined ? null : monthlyChecklist(checklist);
  });
}

export async function loadYearChecklistProgress(
  root: string,
  year: string,
): Promise<Record<string, ChecklistProgress>> {
  const months = (await listPeriods(root, year)).filter(
    ({ kind }) => kind === "month",
  );
  return withAccountsConfig(root, ({ checklists }) =>
    Object.fromEntries(
      months.map(({ name }): [string, ChecklistProgress] => {
        const checklist = checklists[year]?.[name];
        if (!checklist) return [name, { state: "unlinked" }];
        return [
          name,
          {
            state: "linked",
            total: checklist.items.length,
            resolved: checklist.items.filter(
              ({ status }) => status !== "pending",
            ).length,
          },
        ];
      }),
    ),
  );
}

export async function linkChecklist(
  root: string,
  year: string,
  month: string,
  modelName: string,
  revision: string | null,
  checklistRevision?: string,
) {
  await requireMonth(root, year, month);
  return withAccountsConfig(root, async (config, save) => {
    const previous = config.checklists[year]?.[month];
    if (checklistRevision !== (previous && revisionOf(previous))) {
      throw new Error("O checklist mudou. Recarregue antes de continuar.");
    }
    const catalog = modelCatalog(config.models);
    if (catalog.revision !== revision) {
      throw new Error("Os modelos mudaram. Recarregue para escolher o modelo.");
    }
    const model = catalog.models.find((entry) => entry.name === modelName);
    if (!model) throw new Error("Este modelo não está disponível.");
    const checklist: ChecklistData = {
      model: model.name,
      items: model.items.map((label) => ({ label, status: "pending" })),
    };
    (config.checklists[year] ??= {})[month] = checklist;
    await save();
    return monthlyChecklist(checklist);
  });
}

export async function unlinkChecklist(
  root: string,
  year: string,
  month: string,
  revision: string,
) {
  await requireMonth(root, year, month);
  return withAccountsConfig(root, async ({ checklists }, save) => {
    const previous = checklists[year]?.[month];
    if (!previous || revisionOf(previous) !== revision) {
      throw new Error("O checklist mudou. Recarregue antes de continuar.");
    }
    delete checklists[year][month];
    if (!Object.keys(checklists[year]).length) delete checklists[year];
    await save();
    return null;
  });
}

export async function updateChecklist(
  root: string,
  year: string,
  month: string,
  revision: string,
  index: number,
  status: ChecklistStatus,
) {
  await requireMonth(root, year, month);
  return withAccountsConfig(root, async ({ checklists }, save) => {
    const checklist = checklists[year]?.[month];
    if (!checklist) throw new Error("O checklist não está mais disponível.");
    if (revisionOf(checklist) !== revision) {
      throw new Error("O checklist mudou. Recarregue antes de marcar um item.");
    }
    const item = checklist.items[index];
    if (!Number.isInteger(index) || !item || !isChecklistStatus(status)) {
      throw new Error("Item ou situação inválida.");
    }
    if (item.status !== status) {
      item.status = status;
      await save();
    }
    return monthlyChecklist(checklist);
  });
}
