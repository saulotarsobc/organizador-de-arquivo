import { app, dialog, Menu, type MenuItemConstructorOptions } from "electron";

export function createAppMenu(): void {
  const isMac = process.platform === "darwin";

  const template: MenuItemConstructorOptions[] = [
    {
      label: "Arquivo",
      submenu: [
        isMac
          ? { role: "close", accelerator: "COMMAND+W" }
          : { role: "quit", accelerator: "CTRL+W" },
      ],
    },
    {
      label: "Editar",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
      ],
    },
    {
      label: "Exibir",
      submenu: [
        { role: "reload", accelerator: "F5" },
        { role: "forceReload" },
        { role: "toggleDevTools", accelerator: "F12" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Janela",
      submenu: [{ role: "minimize" }, { role: "zoom" }],
    },
    {
      label: "Ajuda",
      submenu: [
        {
          label: "Sobre o aplicativo",
          click: async () => {
            dialog.showMessageBox({
              type: "info",
              title: "Arquivo da Congregação",
              message: `Versão ${app.getVersion()}`,
            });
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}
