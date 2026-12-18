import { createHash, randomUUID } from "node:crypto";
import { constants, createReadStream, type Stats } from "node:fs";
import { copyFile, lstat, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { listDocuments, listServiceYears } from "./archive";
import { validTarget } from "./import-files";

export interface PaymentReceipt {
  month: string;
  name: string;
}

export interface TrackedPaymentReceipt extends PaymentReceipt {
  fingerprint?: { size: number; sha256: string };
}

export interface ListedPaymentReceipt extends PaymentReceipt {
  missing?: true;
}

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

async function receiptArchive(root: string, month: string) {
  const { yearName, exists, directory } = await archiveMonth(root, month);
  const documents =
    exists && (await statIfPresent(directory))?.isDirectory()
      ? await listDocuments(root, yearName, month)
      : [];
  return { directory, documents };
}

export async function listReceiptDocuments(root: string, month: string) {
  return (await receiptArchive(root, month)).documents;
}

async function fingerprintFile(file: string, before: Stats) {
  const hash = createHash("sha256");
  try {
    for await (const chunk of createReadStream(file)) hash.update(chunk);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  const after = await statIfPresent(file);
  if (
    !after?.isFile() ||
    before.ino !== after.ino ||
    before.dev !== after.dev ||
    before.size !== after.size ||
    before.mtimeMs !== after.mtimeMs ||
    before.ctimeMs !== after.ctimeMs
  )
    return;
  return { size: before.size, sha256: hash.digest("hex") };
}

export function createReceiptLookup(root: string) {
  const archives = new Map<string, ReturnType<typeof receiptArchive>>();
  const fingerprints = new Map<string, ReturnType<typeof fingerprintFile>>();

  function archive(month: string) {
    const previous = archives.get(month) ?? receiptArchive(root, month);
    archives.set(month, previous);
    return previous;
  }

  async function fingerprint(file: string, expectedSize?: number) {
    const previous = fingerprints.get(file);
    if (previous) return previous;
    const stat = await statIfPresent(file);
    if (
      !stat?.isFile() ||
      (expectedSize !== undefined && stat.size !== expectedSize)
    )
      return;
    const reading = fingerprintFile(file, stat);
    fingerprints.set(file, reading);
    return reading;
  }

  return {
    async track({
      month,
      name,
    }: PaymentReceipt): Promise<TrackedPaymentReceipt | undefined> {
      const { directory, documents } = await archive(month);
      if (!documents.some((entry) => entry.name === name)) return;
      const signature = await fingerprint(path.join(directory, name));
      if (signature) return { month, name, fingerprint: signature };
    },

    async find({ month, name, fingerprint: signature }: TrackedPaymentReceipt) {
      const { directory, documents } = await archive(month);
      const original = documents.find((entry) => entry.name === name);
      if (!signature)
        return original && { ...original, path: path.join(directory, name) };

      const matches = async (candidate: string) => {
        const actual = await fingerprint(
          path.join(directory, candidate),
          signature.size,
        );
        return (
          actual?.size === signature.size && actual.sha256 === signature.sha256
        );
      };

      if (original && (await matches(name)))
        return { ...original, path: path.join(directory, name) };
      let found: typeof original;
      for (const document of documents) {
        if (document.name === name || !(await matches(document.name))) continue;
        if (found) return;
        found = document;
      }
      if (found) return { ...found, path: path.join(directory, found.name) };
    },
  };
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
