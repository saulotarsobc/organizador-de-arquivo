import { readdir } from "node:fs/promises";
import path from "node:path";
import { parseDocumentType } from "../../src/modules/accounts/document-types";

export interface ServiceYear {
  name: string;
  year: number;
}

export interface AccountsPeriod {
  name: string;
  kind: "month" | "audit";
}

export interface AccountsDocument {
  name: string;
  extension: string;
  number: string | null;
  suggestedType: string | null;
  canOpen: boolean;
  canPreview: boolean;
}

export interface AccountsArchive {
  root: string;
  years: ServiceYear[];
}

export const checklistFilename = "0000-checklist.md";

const collator = new Intl.Collator("pt-BR", { numeric: true });
const previewTypes = new Map([
  [".pdf", "application/pdf"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".png", "image/png"],
  [".webp", "image/webp"],
  [".bmp", "image/bmp"],
  [".gif", "image/gif"],
  [".avif", "image/avif"],
]);

export function documentPreviewType(name: string): string | undefined {
  return previewTypes.get(path.extname(name).toLowerCase());
}

export async function listServiceYears(root: string): Promise<ServiceYear[]> {
  const entries = await readdir(root, { withFileTypes: true });
  return entries
    .flatMap((entry) => {
      const match = /^Ano de Serviço - (\d{4})$/iu.exec(entry.name);
      return entry.isDirectory() && match
        ? [{ name: entry.name, year: Number(match[1]) }]
        : [];
    })
    .sort((a, b) => b.year - a.year);
}

export async function listPeriods(
  root: string,
  yearName: string,
): Promise<AccountsPeriod[]> {
  const serviceYear = (await listServiceYears(root)).find(
    (year) => year.name === yearName,
  );
  if (!serviceYear) throw new Error("Este ano de serviço não está disponível.");

  const entries = await readdir(path.join(root, serviceYear.name), {
    withFileTypes: true,
  });
  const periods = entries.flatMap<AccountsPeriod>((entry) => {
    if (!entry.isDirectory()) return [];
    const month = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(entry.name);
    if (
      month &&
      Number(month[1]) + (Number(month[2]) >= 9 ? 1 : 0) === serviceYear.year
    ) {
      return [{ name: entry.name, kind: "month" }];
    }
    if (/^Auditoria\b/iu.test(entry.name))
      return [{ name: entry.name, kind: "audit" }];
    return [];
  });
  return periods.sort((a, b) =>
    a.kind === b.kind
      ? collator.compare(a.name, b.name)
      : a.kind === "month"
        ? -1
        : 1,
  );
}

export function documentNumber(name: string): string | null {
  return /^(\d{3,})\s+-\s+\S/.exec(name)?.[1] ?? null;
}

export function isDocumentName(name: string): boolean {
  return (
    name.toLowerCase() !== checklistFilename &&
    !/^(desktop\.ini|thumbs\.db|\.ds_store|\.accounts-checklist-[a-f0-9-]+\.tmp)$/i.test(
      name,
    )
  );
}

function suggestType(name: string): string | null {
  const explicit = parseDocumentType(name);
  if (explicit) return explicit.type;
  if (
    /(?:^|[^\p{L}\p{N}])(?:NF-?e?|notas?[ -]fisca(?:l|is))(?=$|[^\p{L}\p{N}])/iu.test(
      name,
    )
  )
    return "NF";
  if (/\bS[\s-]*24\b/i.test(name)) return "S-24";
  if (/\bS[\s-]*26\b/i.test(name)) return "Folha de Contas (S-26)";
  if (/\bS[\s-]*30\b/i.test(name)) return "Relatório mensal (S-30)";
  if (/\bTO[\s-]*62\b/i.test(name)) return "Transferência de fundos (TO-62)";
  if (/extrato.*betel/i.test(name)) return "Extrato de Betel";
  if (/\bextrato\b|^NU_\d+_/i.test(name)) return "Extrato bancário";
  if (/\bcomprovante\b/i.test(name)) return "Comprovante";
  if (/\brecibo\b/i.test(name)) return "Recibo";
  if (/carta de agradecimento/i.test(name)) return "Carta de agradecimento";
  if (/transaç(?:ão|ões)/i.test(name)) return "Remessa";
  if (/\bdonativos?[\s-]+eletr[oô]nic[oa]s?\b/i.test(name))
    return "Donativo eletrônico";
  if (/donativos/i.test(name)) return "Depósito de donativos";
  if (/remessa/i.test(name)) return "Remessa";
  if (/outro documento/i.test(name)) return "Outro documento";
  return null;
}

export async function listDocuments(
  root: string,
  yearName: string,
  periodName: string,
): Promise<AccountsDocument[]> {
  const period = (await listPeriods(root, yearName)).find(
    (item) => item.name === periodName,
  );
  if (!period) throw new Error("Esta pasta não está disponível.");

  const entries = await readdir(path.join(root, yearName, period.name), {
    withFileTypes: true,
  });
  return entries
    .flatMap((entry) => {
      if (!entry.isFile() || !isDocumentName(entry.name)) return [];
      const number = documentNumber(entry.name);
      const extension = path.extname(entry.name);
      const base = extension
        ? entry.name.slice(0, -extension.length)
        : entry.name;
      const description = number ? base.replace(/^\d+\s+-\s+/, "") : base;
      const canPreview = Boolean(documentPreviewType(entry.name));
      return [
        {
          name: entry.name,
          extension,
          number,
          suggestedType: suggestType(description),
          canOpen:
            canPreview || [".tif", ".tiff"].includes(extension.toLowerCase()),
          canPreview,
        },
      ];
    })
    .sort((a, b) => {
      if (a.number && !b.number) return -1;
      if (!a.number && b.number) return 1;
      return collator.compare(a.name, b.name);
    });
}
