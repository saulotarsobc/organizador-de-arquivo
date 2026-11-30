import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import {
  mkdir,
  mkdtemp,
  rename,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { listDocuments } from "./archive";
import { watchPeriodDirectory } from "./watch-period";

test("detecta entrada, renomeação e remoção de arquivos sem observar outro mês", async (t) => {
  const prefix = path.resolve(os.tmpdir(), "contas-watch-test-");
  const root = await mkdtemp(prefix);
  t.after(async () => {
    assert.equal(path.dirname(root), path.dirname(prefix));
    assert.ok(root.startsWith(prefix) && root !== prefix);
    await rm(root, { recursive: true, force: true });
  });
  const year = "Ano de Serviço - 2027";
  const month = "2026-11";
  const directory = path.join(root, year, month);
  const otherMonth = path.join(root, year, "2026-10");
  await mkdir(directory, { recursive: true });
  await mkdir(otherMonth);
  const source = path.join(otherMonth, "recibo.pdf");
  const added = path.join(directory, "recibo.pdf");
  const renamed = path.join(directory, "001 - Recibo.pdf");
  const events = new EventEmitter();
  let notifications = 0;
  const close = watchPeriodDirectory(directory, () => {
    notifications++;
    events.emit("changed");
  });
  t.after(close);

  const nextChange = () =>
    once(events, "changed", { signal: AbortSignal.timeout(5000) });
  const names = async () =>
    (await listDocuments(root, year, month)).map(({ name }) => name);

  await writeFile(source, "recibo");
  await setTimeout(350);
  assert.equal(notifications, 0);

  await Promise.all([nextChange(), rename(source, added)]);
  assert.deepEqual(await names(), ["recibo.pdf"]);

  await Promise.all([nextChange(), rename(added, renamed)]);
  assert.deepEqual(await names(), ["001 - Recibo.pdf"]);

  await Promise.all([nextChange(), unlink(renamed)]);
  assert.deepEqual(await names(), []);

  close();
  const finalCount = notifications;
  await writeFile(added, "outro recibo");
  await setTimeout(350);
  assert.equal(notifications, finalCount);
});
