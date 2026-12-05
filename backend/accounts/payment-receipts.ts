import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, lstat, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { listDocuments, listServiceYears } from "./archive";
import { validTarget } from "./import-files";

export function isPaymentMonth(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(value) &&
    value <= "9999-08"
  );
}

async function archiveMonth(root: string, month: string) {
  if (!isPaymentMonth(month)) throw new Error("Informe um mês válido.");
  const year =
    Number(month.slice(0, 4)) + (Number(month.slice(5)) >= 9 ? 1 : 0);
  const existing = (await listServiceYears(root)).find(
    (entry) => entry.year === year,
  );
  const yearName =
    existing?.name ?? `Ano de Serviço - ${String(year).padStart(4, "0")}`;
  return {
    yearName,
    exists: Boolean(existing),
    directory: path.join(root, yearName, month),
  };
}

async function statIfPresent(target: string) {
  try {
    return await lstat(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function listReceiptDocuments(root: string, month: string) {
  const { yearName, exists, directory } = await archiveMonth(root, month);
  if (!exists || !(await statIfPresent(directory))?.isDirectory()) return [];
  return listDocuments(root, yearName, month);
}

export async function receiptPath(root: string, month: string, name: string) {
  const document = (await listReceiptDocuments(root, month)).find(
    (entry) => entry.name === name,
  );
  if (!document)
    throw new Error("O comprovante não está mais disponível no arquivo.");
  if (!document.canOpen)
    throw new Error("Abra esse tipo de arquivo diretamente na pasta do mês.");
  const { directory } = await archiveMonth(root, month);
  return path.join(directory, document.name);
}

async function copyReceipt(source: string, directory: string) {
  const name = path.basename(source);
  if (!name || !validTarget(name) || !(await statIfPresent(source))?.isFile())
    throw new Error(`O arquivo “${name}” não pode ser anexado.`);
  try {
    await copyFile(source, path.join(directory, name), constants.COPYFILE_EXCL);
    return name;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const extension = path.extname(name);
    const alternative = `${path.basename(name, extension).slice(0, 140)} - ${randomUUID()}${extension}`;
    if (!validTarget(alternative)) throw error;
    await copyFile(
      source,
      path.join(directory, alternative),
      constants.COPYFILE_EXCL,
    );
    return alternative;
  }
}

export async function withCopiedReceipts<T>(
  root: string,
  month: string,
  sources: string[],
  save: (names: string[]) => Promise<T>,
) {
  if (!sources.length) return save([]);
  const { directory } = await archiveMonth(root, month);
  for (const folder of [path.dirname(directory), directory]) {
    await mkdir(folder).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    });
    if (!(await lstat(folder)).isDirectory())
      throw new Error("A pasta de destino não está disponível.");
  }
  const copied: string[] = [];
  try {
    for (const source of new Set(sources))
      copied.push(await copyReceipt(source, directory));
    return await save(copied);
  } catch (error) {
    await Promise.allSettled(
      copied.map((name) => rm(path.join(directory, name), { force: true })),
    );
    throw error;
  }
}
