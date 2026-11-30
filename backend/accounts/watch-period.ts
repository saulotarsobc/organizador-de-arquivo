import { watch } from "node:fs";

export function watchPeriodDirectory(directory: string, onChanged: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Coalesce the multiple notifications a move, copy or rename can generate.
  const watcher = watch(directory, { persistent: false }, () => {
    clearTimeout(timer);
    timer = setTimeout(onChanged, 200);
  });

  function close() {
    clearTimeout(timer);
    watcher.close();
  }

  watcher.on("error", () => {
    close();
    // Recheck the listing immediately. The renderer also polls if the
    // drive stops sending native notifications.
    onChanged();
  });

  return close;
}
