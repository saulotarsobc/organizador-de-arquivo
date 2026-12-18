import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { PaymentReceipt } from "./accounts/payment-receipts";

const droppedFilesChannel = "accounts:accept-dropped-files";
const periodChangedChannel = "accounts:period-changed";
let nextPeriodWatch = 0;

contextBridge.exposeInMainWorld("ipcRenderer", {
  on(...args: Parameters<typeof ipcRenderer.on>) {
    const [channel, listener] = args;
    return ipcRenderer.on(channel, (event, ...args) =>
      listener(event, ...args),
    );
  },
  off(...args: Parameters<typeof ipcRenderer.off>) {
    const [channel, ...omit] = args;
    return ipcRenderer.off(channel, ...omit);
  },
  send(...args: Parameters<typeof ipcRenderer.send>) {
    const [channel, ...omit] = args;
    return ipcRenderer.send(channel, ...omit);
  },
  invoke(...args: Parameters<typeof ipcRenderer.invoke>) {
    const [channel, ...omit] = args;
    if (channel === droppedFilesChannel)
      throw new Error("Use arquivos soltos no aplicativo.");
    return ipcRenderer.invoke(channel, ...omit);
  },
  selectDroppedFiles(files: File[], year: string, period: string) {
    const filePaths = files.map((file) => webUtils.getPathForFile(file));
    if (filePaths.some((filePath) => !filePath))
      throw new Error(
        "Arraste os arquivos diretamente do Explorador de Arquivos.",
      );
    return ipcRenderer.invoke(droppedFilesChannel, year, period, filePaths);
  },
  savePaymentReceipts(
    editing: boolean,
    billId: string,
    month: string,
    linked: PaymentReceipt[],
    selectionId?: string,
  ) {
    return ipcRenderer.invoke(
      editing ? "payments:edit" : "payments:settle",
      billId,
      month,
      linked,
      selectionId,
    );
  },
  reopenPayment(billId: string, month: string) {
    return ipcRenderer.invoke("payments:reopen", billId, month);
  },
  watchPeriod(year: string, period: string, onChanged: () => void) {
    const id = ++nextPeriodWatch;
    let active = true;
    function onEvent(_event: Electron.IpcRendererEvent, watchId: number) {
      if (active && watchId === id) onChanged();
    }

    ipcRenderer.on(periodChangedChannel, onEvent);
    void ipcRenderer.invoke("accounts:watch-period", id, year, period).then(
      () => {
        // Catch changes between the initial listing and watcher startup.
        if (active) onChanged();
      },
      () => {}, // Periodic checks still run if native watching is unavailable.
    );
    return () => {
      active = false;
      ipcRenderer.removeListener(periodChangedChannel, onEvent);
      void ipcRenderer.invoke("accounts:unwatch-period", id).catch(() => {});
    };
  },
});
