import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { randomUUID } from "node:crypto";
import { lstat, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  listDocuments,
  listPeriods,
  listServiceYears,
  type AccountsArchive,
} from "./archive";
import {
  linkChecklist,
  loadChecklist,
  loadModels,
  loadYearChecklistProgress,
  saveModels,
  unlinkChecklist,
  updateChecklist,
  type ChecklistModel,
  type ChecklistStatus,
} from "./checklist";
import {
  describeImport,
  importDirectory,
  importFiles,
  type ImportDraft,
} from "./import-files";
import { withAccountsConfig } from "./config";
import { listReceiptDocuments, type PaymentReceipt } from "./payment-receipts";
import { readDocumentPreview } from "./preview";
import {
  createRecurringBill,
  listMonthlyPayments,
  removeRecurringBill,
  reopenPayment,
  resolvePaymentReceipt,
  settlePayment,
  type RecurringBillDraft,
} from "./recurring-payments";
import {
  applyNames,
  previewNames,
  type NameChange,
  type NameDraft,
} from "./rename";
import { watchPeriodDirectory } from "./watch-period";

function configurationPath() {
  return path.join(app.getPath("userData"), "accounts-directory.txt");
}

async function configuredRoot(): Promise<string | null> {
  try {
    const root = await readFile(configurationPath(), "utf8");
    return path.isAbsolute(root) ? root : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function requireRoot() {
  const root = await configuredRoot();
  if (!root) throw new Error("Selecione a pasta de contas primeiro.");
  return root;
}

export function registerAccountsHandlers() {
  registerPaymentHandlers();
  const periodWatches = new Map<
    Electron.WebContents,
    { id: number; stop: () => void }
  >();
  const imports = new Map<
    number,
    {
      id: string;
      root: string;
      year: string;
      period: string;
      sources: Map<number, string>;
      busy: boolean;
    }
  >();
  const importWindows = new WeakSet<Electron.WebContents>();
  const reviews = new Map<
    number,
    {
      id: string;
      root: string;
      year: string;
      month: string;
      drafts: NameDraft[];
      changes: NameChange[];
    }
  >();
  let applying = false;
  ipcMain.handle(
    "accounts:archive",
    async (): Promise<AccountsArchive | null> => {
      const root = await configuredRoot();
      if (!root) return null;
      const years = await listServiceYears(root);
      if (years.length) await withAccountsConfig(root, () => undefined);
      return { root, years };
    },
  );

  ipcMain.handle(
    "accounts:choose-directory",
    async (event): Promise<AccountsArchive | null> => {
      const window = BrowserWindow.fromWebContents(event.sender);
      if (!window) return null;
      const result = await dialog.showOpenDialog(window, {
        title: "Selecionar pasta de contas",
        defaultPath: (await configuredRoot()) ?? undefined,
        properties: ["openDirectory", "dontAddToRecent"],
      });
      if (result.canceled || !result.filePaths[0]) return null;
      const root = result.filePaths[0];
      const years = await listServiceYears(root);
      if (!years.length) {
        throw new Error(
          "Selecione a pasta que contém as subpastas ‘Ano de Serviço - AAAA’. A pasta anterior foi mantida.",
        );
      }
      await withAccountsConfig(root, () => undefined);
      reviews.delete(event.sender.id);
      imports.delete(event.sender.id);
      await writeFile(configurationPath(), root, "utf8");
      return { root, years };
    },
  );

  ipcMain.handle("accounts:periods", async (_event, year: string) =>
    listPeriods(await requireRoot(), year),
  );
  ipcMain.handle("accounts:checklist-models", async () =>
    loadModels(await requireRoot()),
  );
  ipcMain.handle("accounts:checklist-progress", async (_event, year: string) =>
    loadYearChecklistProgress(await requireRoot(), year),
  );
  ipcMain.handle(
    "accounts:save-checklist-models",
    async (_event, models: ChecklistModel[], revision: string | null) =>
      saveModels(await requireRoot(), models, revision),
  );
  ipcMain.handle(
    "accounts:checklist",
    async (_event, year: string, month: string) =>
      loadChecklist(await requireRoot(), year, month),
  );
  ipcMain.handle(
    "accounts:link-checklist",
    async (
      _event,
      year: string,
      month: string,
      name: string,
      revision: string | null,
      checklistRevision?: string,
    ) =>
      linkChecklist(
        await requireRoot(),
        year,
        month,
        name,
        revision,
        checklistRevision,
      ),
  );
  ipcMain.handle(
    "accounts:unlink-checklist",
    async (_event, year: string, month: string, revision: string) =>
      unlinkChecklist(await requireRoot(), year, month, revision),
  );
  ipcMain.handle(
    "accounts:update-checklist",
    async (
      _event,
      year: string,
      month: string,
      revision: string,
      index: number,
      status: ChecklistStatus,
    ) =>
      updateChecklist(
        await requireRoot(),
        year,
        month,
        revision,
        index,
        status,
      ),
  );
  ipcMain.handle(
    "accounts:documents",
    async (_event, year: string, period: string) =>
      listDocuments(await requireRoot(), year, period),
  );
  ipcMain.handle(
    "accounts:watch-period",
    async ({ sender }, id: number, year: string, period: string) => {
      if (sender.isDestroyed()) return;
      periodWatches.get(sender)?.stop();
      let closeWatch: (() => void) | undefined;
      const subscription = { id, stop };

      function stop() {
        periodWatches.delete(sender);
        sender.off("destroyed", stop);
        sender.off("render-process-gone", stop);
        sender.off("did-start-navigation", onNavigation);
        closeWatch?.();
      }

      function onNavigation(details: {
        isMainFrame: boolean;
        isSameDocument: boolean;
      }) {
        if (details.isMainFrame && !details.isSameDocument) stop();
      }

      periodWatches.set(sender, subscription);
      sender.once("destroyed", stop);
      sender.once("render-process-gone", stop);
      sender.on("did-start-navigation", onNavigation);
      try {
        const directory = await importDirectory(
          await requireRoot(),
          year,
          period,
        );
        // The view may have closed or changed while resolving the directory.
        if (periodWatches.get(sender) !== subscription) return;
        closeWatch = watchPeriodDirectory(directory, () => {
          if (
            !sender.isDestroyed() &&
            periodWatches.get(sender) === subscription
          )
            sender.send("accounts:period-changed", id);
        });
      } catch (error) {
        if (periodWatches.get(sender) === subscription) stop();
        throw error;
      }
    },
  );
  ipcMain.handle("accounts:unwatch-period", ({ sender }, id: number) => {
    const subscription = periodWatches.get(sender);
    if (subscription?.id === id) subscription.stop();
  });

  function importSelection(
    sender: Electron.WebContents,
    root: string,
    year: string,
    period: string,
    filePaths: string[],
  ) {
    if (sender.isDestroyed())
      throw new Error("Selecione os arquivos novamente.");
    const id = randomUUID();
    imports.set(sender.id, {
      id,
      root,
      year,
      period,
      busy: false,
      sources: new Map(filePaths.map((source, index) => [index, source])),
    });
    if (!importWindows.has(sender)) {
      importWindows.add(sender);
      const senderId = sender.id;
      sender.once("destroyed", () => imports.delete(senderId));
    }
    return { id, files: filePaths.map(describeImport) };
  }

  ipcMain.handle(
    "accounts:choose-import-files",
    async (event, year: string, period: string) => {
      const sender = event.sender;
      const window = BrowserWindow.fromWebContents(sender);
      if (!window) return null;
      const root = await requireRoot();
      await importDirectory(root, year, period);
      const { canceled, filePaths } = await dialog.showOpenDialog(window, {
        title: "Selecionar arquivos para adicionar",
        properties: ["openFile", "multiSelections", "dontAddToRecent"],
      });
      if (canceled || !filePaths.length || sender.isDestroyed()) return null;
      if (root !== (await requireRoot()))
        throw new Error(
          "A pasta de contas mudou. Selecione os arquivos novamente.",
        );
      return importSelection(sender, root, year, period, filePaths);
    },
  );

  ipcMain.handle(
    "accounts:accept-dropped-files",
    async (event, year: string, period: string, filePaths: string[]) => {
      if (
        !Array.isArray(filePaths) ||
        !filePaths.length ||
        filePaths.some(
          (filePath) =>
            typeof filePath !== "string" || !path.isAbsolute(filePath),
        )
      )
        throw new Error(
          "Arraste os arquivos diretamente do Explorador de Arquivos.",
        );
      const root = await requireRoot();
      await importDirectory(root, year, period);
      const paths = [...new Set(filePaths)];
      const items = await Promise.all(
        paths.map((filePath) => lstat(filePath).catch(() => null)),
      );
      if (items.some((item) => !item?.isFile()))
        throw new Error(
          "Solte apenas arquivos que estejam acessíveis no Explorador de Arquivos.",
        );
      return importSelection(event.sender, root, year, period, paths);
    },
  );
  ipcMain.handle("accounts:cancel-import", (event, id: string) => {
    const selection = imports.get(event.sender.id);
    if (selection?.id === id && !selection.busy)
      imports.delete(event.sender.id);
  });
  ipcMain.handle(
    "accounts:save-import",
    async (event, id: string, drafts: ImportDraft[]) => {
      const senderId = event.sender.id;
      const selection = imports.get(senderId);
      if (!selection || selection.id !== id)
        throw new Error("Selecione os arquivos novamente.");
      if (selection.busy)
        throw new Error("Já estamos copiando os arquivos selecionados.");
      selection.busy = true;
      try {
        if (selection.root !== (await requireRoot()))
          throw new Error(
            "A pasta de contas mudou. Selecione os arquivos novamente.",
          );
        const directory = await importDirectory(
          selection.root,
          selection.year,
          selection.period,
        );
        const result = await importFiles(directory, selection.sources, drafts);
        for (const fileId of result.saved) selection.sources.delete(fileId);
        if (!result.issues.length && imports.get(senderId) === selection)
          imports.delete(senderId);
        return result;
      } finally {
        selection.busy = false;
      }
    },
  );
  ipcMain.handle(
    "accounts:preview-document",
    async (_event, year: string, period: string, name: string) =>
      readDocumentPreview(await requireRoot(), year, period, name),
  );
  ipcMain.handle(
    "accounts:review-names",
    async (event, year: string, month: string, drafts: NameDraft[]) => {
      reviews.delete(event.sender.id);
      const root = await requireRoot();
      const preview = await previewNames(root, year, month, drafts);
      if (preview.issues.length || !preview.changes.length)
        return { ...preview, id: null };
      const id = randomUUID();
      reviews.set(event.sender.id, {
        id,
        root,
        year,
        month,
        drafts,
        changes: preview.changes,
      });
      return { ...preview, id };
    },
  );
  ipcMain.handle("accounts:apply-names", async (event, id: string) => {
    if (applying) throw new Error("Outra renomeação está em andamento.");
    const review = reviews.get(event.sender.id);
    if (!review || review.id !== id)
      throw new Error("Confira a prévia novamente antes de aplicar.");
    applying = true;
    reviews.delete(event.sender.id);
    try {
      if (review.root !== (await requireRoot()))
        throw new Error("A pasta de contas mudou. Revise os nomes novamente.");
      return await applyNames(
        review.root,
        review.year,
        review.month,
        review.drafts,
        review.changes,
      );
    } finally {
      applying = false;
    }
  });
  ipcMain.handle(
    "accounts:open-folder",
    async (_event, year: string, periodName?: string) => {
      const root = await requireRoot();
      let folder: string;
      if (periodName === undefined) {
        const serviceYear = (await listServiceYears(root)).find(
          (item) => item.name === year,
        );
        if (!serviceYear)
          throw new Error("Este ano de serviço não está disponível.");
        folder = path.join(root, serviceYear.name);
      } else {
        const period = (await listPeriods(root, year)).find(
          (item) => item.name === periodName,
        );
        if (!period) throw new Error("Esta pasta não está disponível.");
        folder = path.join(root, year, period.name);
      }

      const message = await shell.openPath(folder);
      if (message) throw new Error("Não foi possível abrir a pasta.");
    },
  );
  ipcMain.handle(
    "accounts:open-document",
    async (_event, year: string, period: string, name: string) => {
      const root = await requireRoot();
      const document = (await listDocuments(root, year, period)).find(
        (item) => item.name === name,
      );
      if (!document?.canOpen)
        throw new Error("Este documento não pode ser aberto pelo app.");
      const message = await shell.openPath(
        path.join(root, year, period, document.name),
      );
      if (message)
        throw new Error(
          "Não foi possível abrir o documento no aplicativo padrão do Windows.",
        );
    },
  );
}

function registerPaymentHandlers() {
  const selections = new WeakMap<
    Electron.WebContents,
    { id: string; root: string; paths: string[] }
  >();

  ipcMain.handle("payments:list", async (_event, month: string) =>
    listMonthlyPayments(await requireRoot(), month),
  );
  ipcMain.handle("payments:create", async (_event, draft: RecurringBillDraft) =>
    createRecurringBill(await requireRoot(), draft),
  );
  ipcMain.handle("payments:documents", async (_event, month: string) =>
    listReceiptDocuments(await requireRoot(), month),
  );
  ipcMain.handle("payments:remove", async (_event, billId: string) =>
    removeRecurringBill(await requireRoot(), billId),
  );
  ipcMain.handle(
    "payments:reopen",
    async (_event, billId: string, month: string) =>
      reopenPayment(await requireRoot(), billId, month),
  );
  ipcMain.handle("payments:choose-receipts", async ({ sender }) => {
    const window = BrowserWindow.fromWebContents(sender);
    if (!window) return null;
    const root = await requireRoot();
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title: "Selecionar comprovantes",
      properties: ["openFile", "multiSelections", "dontAddToRecent"],
    });
    if (canceled || !filePaths.length || sender.isDestroyed()) return null;
    if (root !== (await requireRoot()))
      throw new Error(
        "A pasta de contas mudou. Selecione os comprovantes novamente.",
      );
    const id = randomUUID();
    selections.set(sender, { id, root, paths: filePaths });
    return { id, files: filePaths.map((file) => path.basename(file)) };
  });
  ipcMain.handle("payments:cancel-receipts", ({ sender }, id: string) => {
    if (selections.get(sender)?.id === id) selections.delete(sender);
  });
  for (const mode of ["settle", "edit"] as const) {
    ipcMain.handle(
      `payments:${mode}`,
      async (
        { sender },
        billId: string,
        month: string,
        linked: PaymentReceipt[],
        selectionId?: string,
      ) => {
        const root = await requireRoot();
        const selection =
          selectionId === undefined ? undefined : selections.get(sender);
        if (
          selectionId !== undefined &&
          (!selection ||
            selection.id !== selectionId ||
            selection.root !== root)
        )
          throw new Error("Selecione os comprovantes novamente.");
        const settlement = await settlePayment(
          root,
          billId,
          month,
          linked,
          selection?.paths ?? [],
          mode,
        );
        if (selection && selections.get(sender) === selection)
          selections.delete(sender);
        return settlement;
      },
    );
  }
  ipcMain.handle(
    "payments:open-receipt",
    async (_event, billId: string, month: string, index: number) => {
      const file = await resolvePaymentReceipt(
        await requireRoot(),
        billId,
        month,
        index,
      );
      if (await shell.openPath(file))
        throw new Error(
          "Não foi possível abrir o comprovante no visualizador do sistema.",
        );
      return path.basename(file);
    },
  );
}
