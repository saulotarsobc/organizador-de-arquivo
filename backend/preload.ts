import { contextBridge, ipcRenderer, webUtils } from "electron";

const droppedFilesChannel = "accounts:accept-dropped-files";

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
});

console.log("preload here!");
