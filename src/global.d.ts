import type { IpcRendererEvent } from "electron";
import type { ImportSelection } from "../backend/accounts/import-files";
import type { PaymentReceipt } from "../backend/accounts/payment-receipts";

declare global {
  interface Window {
    /** Typed bridge exposed by backend/preload.ts via contextBridge */
    ipcRenderer: {
      on(
        channel: string,
        listener: (event: IpcRendererEvent, ...args: unknown[]) => void,
      ): void;
      off(
        channel: string,
        listener: (event: IpcRendererEvent, ...args: unknown[]) => void,
      ): void;
      send(channel: string, ...args: unknown[]): void;
      invoke<T = unknown>(channel: string, ...args: unknown[]): Promise<T>;
      selectDroppedFiles(
        files: File[],
        year: string,
        period: string,
      ): Promise<ImportSelection>;
      savePaymentReceipts(
        editing: boolean,
        billId: string,
        month: string,
        linked: PaymentReceipt[],
        selectionId?: string,
      ): Promise<void>;
      reopenPayment(billId: string, month: string): Promise<void>;
      watchPeriod(
        year: string,
        period: string,
        onChanged: () => void,
      ): () => void;
    };
  }
}

export {};
