import { constants } from "node:fs";
import { copyFile, lstat, readdir } from "node:fs/promises";
import path from "node:path";
import {
  documentTypes,
  importTarget,
} from "../../src/modules/accounts/document-types";
import { isDocumentName, listPeriods } from "./archive";

export interface ImportFile {
  id: number;
  name: string;
  base: string;
  extension: string;
}

export interface ImportSelection {
  id: string;
  files: ImportFile[];
}

export interface ImportDraft {
  id: number;
  base: string;
  type: string;
}

export interface ImportResult {
  saved: number[];
  issues: { id: number; message: string }[];
}

export function describeImport(source: string, id: number): ImportFile {
  const name = path.basename(source);
  const extension = path.extname(name);
  return { id, name, base: path.basename(name, extension), extension };
}

export async function importDirectory(
  root: string,
  year: string,
  period: string,
) {
  const match = (await listPeriods(root, year)).find(
    ({ name }) => name === period,
  );
  if (!match) throw new Error("A pasta de destino não está disponível.");
  return path.join(root, year, match.name);
}

const types = new Set<string>(documentTypes);
const nameKey = (name: string) => name.normalize("NFC").toUpperCase();

export function validTarget(name: string) {
  return (
    name.length <= 255 &&
    !/[<>:"/\\|?*]/u.test(name) &&
    !Array.from(name).some((character) => character.charCodeAt(0) < 32) &&
    !/[. ]$/.test(name) &&
    !/^(?:CON|PRN|AUX|NUL|(?:COM|LPT)[1-9¹²³]) *(?:\.|$)/i.test(name) &&
    isDocumentName(name)
  );
}

export async function importFiles(
  directory: string,
  sources: ReadonlyMap<number, string>,
  drafts: ImportDraft[],
): Promise<ImportResult> {
  if (
    !Array.isArray(drafts) ||
    !drafts.length ||
    drafts.length > sources.size
  ) {
    throw new Error("Selecione os arquivos que deseja adicionar.");
  }

  const existing = new Set((await readdir(directory)).map(nameKey));
  const selected = new Set<number>();
  const proposals = new Map<string, number>();
  const plan: { id: number; source: string; name: string }[] = [];
  const issues: ImportResult["issues"] = [];

  for (const draft of drafts) {
    if (
      !draft ||
      !Number.isInteger(draft.id) ||
      selected.has(draft.id) ||
      typeof draft.base !== "string" ||
      typeof draft.type !== "string" ||
      (draft.type !== "" && !types.has(draft.type))
    )
      throw new Error("A seleção de arquivos é inválida.");

    const { id, base, type } = draft;
    const source = sources.get(id);
    if (!source) throw new Error("Selecione os arquivos novamente.");
    selected.add(id);

    const { extension } = describeImport(source, id);
    const name = importTarget(base, type, extension);
    const key = nameKey(name);
    if (
      !base.trim() ||
      !validTarget(name) ||
      path.extname(name) !== extension
    ) {
      issues.push({
        id,
        message: "Use um nome válido, sem alterar a extensão.",
      });
    } else if (existing.has(key)) {
      issues.push({ id, message: `Já existe “${name}” nesta pasta.` });
    } else {
      proposals.set(key, (proposals.get(key) ?? 0) + 1);
      plan.push({ id, source, name });
    }
  }

  for (const { id, name } of plan) {
    if ((proposals.get(nameKey(name)) ?? 0) > 1)
      issues.push({
        id,
        message: "Outro arquivo selecionado tem o mesmo nome final.",
      });
  }
  if (issues.length) return { saved: [], issues };

  const saved: number[] = [];
  for (const { id, source, name } of plan) {
    try {
      if (!(await lstat(source)).isFile()) {
        issues.push({
          id,
          message: "O item selecionado não é mais um arquivo comum.",
        });
        continue;
      }
      await copyFile(
        source,
        path.join(directory, name),
        constants.COPYFILE_EXCL,
      );
      saved.push(id);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      issues.push({
        id,
        message:
          code === "EEXIST"
            ? `Já existe “${name}” nesta pasta.`
            : code === "ENOENT"
              ? "O arquivo de origem ou a pasta de destino não está mais disponível."
              : "Não foi possível copiar o arquivo. Confira o acesso à origem e ao destino.",
      });
    }
  }

  return { saved, issues };
}
