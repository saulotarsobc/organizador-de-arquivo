import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { documentTypes } from "../../src/modules/accounts/document-types";
import { documentNumber, isDocumentName, listPeriods } from "./archive";
import { withRenamedPaymentReceipts } from "./recurring-payments";

export interface NameDraft {
  source: string;
  type: string | null;
  detail: string;
}

export interface NameChange {
  source: string;
  target: string;
}

export interface NamePreview {
  changes: NameChange[];
  issues: string[];
}

export interface RenameResult {
  changed: NameChange[];
  issues: string[];
}

function nameKey(name: string) {
  return name.normalize("NFC").toUpperCase();
}

const types = new Set<string>(documentTypes);

async function monthlyDirectory(root: string, year: string, month: string) {
  const period = (await listPeriods(root, year)).find(
    (item) => item.kind === "month" && item.name === month,
  );
  if (!period)
    throw new Error("Escolha uma pasta mensal para organizar os nomes.");
  return path.join(root, year, period.name);
}

async function planNames(
  directory: string,
  drafts: NameDraft[],
): Promise<NamePreview> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = entries.filter(
    (entry) => entry.isFile() && isDocumentName(entry.name),
  );
  const filesByName = new Set(files.map((entry) => entry.name));
  const knownNames = new Set(entries.map((entry) => nameKey(entry.name)));
  const usedTargets = new Set<string>();
  const selected = new Set<string>();
  const changes: NameChange[] = [];
  const issues: string[] = [];

  if (
    !Array.isArray(drafts) ||
    drafts.length === 0 ||
    drafts.length !== files.length
  ) {
    return {
      changes,
      issues: [
        "A lista de arquivos mudou. Feche a janela, atualize a pasta e tente novamente.",
      ],
    };
  }

  for (const [index, draft] of drafts.entries()) {
    if (
      !draft ||
      typeof draft.source !== "string" ||
      (draft.type !== null && typeof draft.type !== "string") ||
      typeof draft.detail !== "string"
    ) {
      return {
        changes: [],
        issues: ["A seleção contém uma proposta de nome inválida."],
      };
    }
    const { source, type } = draft;
    if (selected.has(source) || !filesByName.has(source)) {
      issues.push(
        `O arquivo “${source}” não está disponível ou foi selecionado mais de uma vez.`,
      );
      continue;
    }
    selected.add(source);
    if (type !== null && !types.has(type)) {
      issues.push(`Escolha um tipo para “${source}”.`);
      continue;
    }

    const detail = draft.detail.trim();
    const prefix = String(index + 1).padStart(3, "0");
    const extension = path.extname(source);
    const description = documentNumber(source)
      ? source.replace(/^\d+\s+-\s+/, "")
      : source;
    const target =
      type === null
        ? `${prefix} - ${description}`
        : [prefix, type, ...(detail ? [detail] : [])].join(" - ") + extension;
    if (type !== null && !extension && path.extname(target)) {
      issues.push(
        `Use um complemento sem pontos para “${source}” para manter o arquivo sem extensão.`,
      );
      continue;
    }
    if (
      /[<>:"/\\|?*]/u.test(target) ||
      [...target].some((char) => char.charCodeAt(0) < 32) ||
      /[. ]$/.test(target) ||
      target.length > 255
    ) {
      issues.push(
        `O novo nome de “${source}” é longo demais ou contém caracteres inválidos.`,
      );
      continue;
    }
    if (source === target) continue;
    const key = nameKey(target);
    if (usedTargets.has(key)) {
      issues.push(`O nome “${target}” foi proposto mais de uma vez.`);
      continue;
    }
    changes.push({ source, target });
    usedTargets.add(key);
  }

  const movingNames = new Set(changes.map(({ source }) => nameKey(source)));
  for (const { target } of changes) {
    if (knownNames.has(nameKey(target)) && !movingNames.has(nameKey(target))) {
      issues.push(`O nome “${target}” já existe e não faz parte da troca.`);
    }
  }

  return { changes, issues };
}

export async function previewNames(
  root: string,
  year: string,
  month: string,
  drafts: NameDraft[],
) {
  return planNames(await monthlyDirectory(root, year, month), drafts);
}

const exec = promisify(execFile);
// File.Move's two-argument overload refuses to replace an existing file on Windows.
// Paths are passed as data, not interpolated into a shell command.
const moveScript = Buffer.from(
  "$ErrorActionPreference = 'Stop'\n[System.IO.File]::Move($env:CONTAS_SOURCE_FILE, $env:CONTAS_TARGET_FILE)",
  "utf16le",
).toString("base64");

export async function moveWithoutReplacing(source: string, target: string) {
  const powershell = path.join(
    process.env.SystemRoot ?? "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  await exec(
    powershell,
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", moveScript],
    {
      windowsHide: true,
      env: {
        ...process.env,
        CONTAS_SOURCE_FILE: source,
        CONTAS_TARGET_FILE: target,
      },
    },
  );
}

export async function applyNames(
  root: string,
  year: string,
  month: string,
  drafts: NameDraft[],
  expected: NameChange[],
): Promise<RenameResult> {
  if (process.platform !== "win32")
    throw new Error("A renomeação desta versão está disponível no Windows.");
  const directory = await monthlyDirectory(root, year, month);
  const { changes, issues } = await planNames(directory, drafts);
  if (issues.length) return { changed: [], issues };
  if (
    !Array.isArray(expected) ||
    expected.length !== changes.length ||
    changes.some(
      (change, index) =>
        change.source !== expected[index]?.source ||
        change.target !== expected[index]?.target,
    )
  )
    return {
      changed: [],
      issues: ["A pasta mudou desde a revisão. Confira a prévia novamente."],
    };

  return withRenamedPaymentReceipts(root, month, changes, () =>
    moveNames(directory, changes),
  );
}

async function moveNames(
  directory: string,
  changes: NameChange[],
): Promise<RenameResult> {
  const pending = new Map(
    changes.map((change) => [
      nameKey(change.source),
      { ...change, current: change.source },
    ]),
  );
  const journal: { original: string; from: string; to: string }[] = [];
  const currentNames = new Map(changes.map(({ source }) => [source, source]));
  const move = (from: string, to: string) =>
    moveWithoutReplacing(path.join(directory, from), path.join(directory, to));
  let attempted: string | undefined;

  try {
    while (pending.size) {
      const ready = [...pending.values()].find(
        ({ target }) => !pending.has(nameKey(target)),
      );
      const next = ready ?? pending.values().next().value!;
      attempted = next.source;
      // A name swap needs one vacant slot. Only cycles use a temporary name.
      const target = ready ? next.target : `contas-ordem-${randomUUID()}.tmp`;
      await move(next.current, target);
      journal.push({ original: next.source, from: next.current, to: target });
      currentNames.set(next.source, target);
      pending.delete(nameKey(next.current));
      if (!ready) pending.set(nameKey(target), { ...next, current: target });
    }
  } catch {
    const issues = [
      `Não foi possível renomear “${attempted}”. Verifique se o arquivo está aberto ou se o Drive está disponível.`,
    ];
    for (const { original, from, to } of journal.reverse()) {
      if (currentNames.get(original) !== to) continue;
      try {
        await move(to, from);
        currentNames.set(original, from);
      } catch {
        // A concurrent change can block a rollback. Never overwrite its destination.
      }
    }
    const changed = [...currentNames].flatMap(([source, target]) =>
      source === target ? [] : [{ source, target }],
    );
    if (changed.length)
      issues.push(
        "O Drive impediu restaurar alguns nomes. A lista abaixo mostra os arquivos que ainda estão com outro nome.",
      );
    return { changed, issues };
  }
  return { changed: changes, issues: [] };
}
