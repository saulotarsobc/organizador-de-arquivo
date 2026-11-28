import { app, BrowserWindow, shell } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { displayName } from "../package.json";
import { registerAccountsHandlers } from "./accounts/ipc";
import { registerIpcHandlers } from "./utils/ipc";
import { createAppMenu } from "./utils/menu";
import { registerUpdateHandlers, setupAutoUpdater } from "./utils/updater";

// === Path Configuration ===
const __dirname = path.dirname(fileURLToPath(import.meta.url));
process.env.APP_ROOT = path.join(__dirname, "..");

export const VITE_DEV_SERVER_URL = process.env["VITE_DEV_SERVER_URL"];

export const MAIN_DIST = path.join(
  process.env.APP_ROOT,
  "..",
  "dist",
  "backend",
);

export const RENDERER_DIST = path.join(
  process.env.APP_ROOT,
  "..",
  "dist",
  "frontend",
);

// Public folder path (dev vs production)
process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT!, "..", "public")
  : RENDERER_DIST;

// === Application State ===
let mainWindow: BrowserWindow | null = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    title: `${displayName} - v${app.getVersion()}`,
    icon:
      process.platform === "darwin"
        ? undefined
        : path.join(
            process.env.VITE_PUBLIC,
            process.platform === "win32" ? "icon.ico" : "icon.png",
          ),
    width: 1200,
    height: 800,
    minHeight: 600,
    minWidth: 800,
    webPreferences: {
      preload: path.join(__dirname, "preload.mjs"),
      contextIsolation: true,
      nodeIntegration: false,
      plugins: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const { protocol } = new URL(url);

    if (protocol === "https:" || protocol === "http:") {
      void shell.openExternal(url).catch((error: unknown) => {
        console.error("Failed to open external link:", error);
      });
    }

    return {
      action: "deny",
    };
  });

  if (VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(RENDERER_DIST, "index.html"));
  }
}

app.on("ready", () => {
  registerIpcHandlers();
  registerAccountsHandlers();
  registerUpdateHandlers();
  createWindow();
  createAppMenu();
  // After the window: update events are sent to open windows, and the check
  // starts as soon as the first one exists.
  setupAutoUpdater();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("second-instance", () => {
  // Focus main window if user tries to run a second instance
  if (mainWindow) {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
  }
});

app.on("activate", () => {
  const allWindows = BrowserWindow.getAllWindows();
  if (allWindows.length) {
    allWindows[0].focus();
  } else {
    createWindow();
  }
});
