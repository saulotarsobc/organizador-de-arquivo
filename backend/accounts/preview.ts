import { open } from "node:fs/promises";
import path from "node:path";
import { documentPreviewType, listDocuments } from "./archive";

export interface PreviewData {
  contentType: string;
  data: Uint8Array<ArrayBuffer>;
}

const maxBytes = 50 * 1024 * 1024;

export async function readDocumentPreview(
  root: string,
  year: string,
  period: string,
  name: string,
): Promise<PreviewData> {
  const document = (await listDocuments(root, year, period)).find(
    (item) => item.name === name,
  );
  const contentType =
    document?.canPreview && documentPreviewType(document.name);
  if (!document || !contentType)
    throw new Error("Não há prévia para este arquivo.");

  const file = await open(path.join(root, year, period, document.name), "r");
  try {
    const info = await file.stat();
    if (!info.isFile()) throw new Error("O documento não está disponível.");
    if (info.size > maxBytes)
      throw new Error(
        "Este arquivo tem mais de 50 MB. Use a opção de abrir externamente.",
      );
    if (!info.size) throw new Error("Este arquivo está vazio.");

    const data = new Uint8Array(info.size);
    let offset = 0;
    while (offset < data.length) {
      const { bytesRead } = await file.read(
        data,
        offset,
        data.length - offset,
        offset,
      );
      if (!bytesRead)
        throw new Error(
          "O arquivo mudou durante a leitura. Abra a prévia novamente.",
        );
      offset += bytesRead;
    }
    return { contentType, data };
  } finally {
    await file.close();
  }
}
