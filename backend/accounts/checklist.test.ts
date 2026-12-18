import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { checklistFilename, listDocuments } from "./archive";
import {
  linkChecklist,
  loadChecklist,
  loadModels,
  loadYearChecklistProgress,
  saveModels,
  unlinkChecklist,
  updateChecklist,
} from "./checklist";
import { createRecurringBill, listMonthlyPayments } from "./recurring-payments";

const year = "Ano de Serviço - 2026";
const month = "2025-10";

async function fixture(t: TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), "accounts-checklist-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = path.join(root, year, month);
  await mkdir(directory, { recursive: true });
  return { root, directory, file: path.join(directory, checklistFilename) };
}

test("vincula uma cópia mensal e salva as três situações no JSON da unidade", async (t) => {
  const { root, directory, file } = await fixture(t);
  const legacy = "0000-checklist-contas_de_outubro_2025.pdf";
  await writeFile(path.join(directory, legacy), "PDF anterior");
  const initial = await loadModels(root);
  assert.equal(initial.models[0].items.length, 12);
  const model = {
    name: "Fechamento & arquivo",
    items: ["Folha (S-26)", "Transferência", "Anexo [extra]"],
  };
  const catalog = await saveModels(root, [model], initial.revision);
  assert.deepEqual((await loadModels(root)).models, [model]);
  assert.equal(await loadChecklist(root, year, month), null);

  const linked = await linkChecklist(
    root,
    year,
    month,
    model.name,
    catalog.revision,
  );
  const marked = await updateChecklist(
    root,
    year,
    month,
    linked.revision,
    0,
    "checked",
  );
  const complete = await updateChecklist(
    root,
    year,
    month,
    marked.revision,
    1,
    "not-applicable",
  );
  assert.deepEqual(
    complete.items.map(({ status }) => status),
    ["checked", "not-applicable", "pending"],
  );
  const config = JSON.parse(
    await readFile(path.join(root, ".config.json"), "utf8"),
  );
  assert.deepEqual(config.checklists[year][month], {
    model: model.name,
    items: complete.items,
  });
  await assert.rejects(readFile(file), { code: "ENOENT" });

  await saveModels(
    root,
    [{ ...model, items: ["Item novo"] }],
    catalog.revision,
  );
  assert.deepEqual(await loadChecklist(root, year, month), complete);
  assert.deepEqual(
    (await listDocuments(root, year, month)).map(({ name }) => name),
    [legacy],
  );
  assert.equal(
    await readFile(path.join(directory, legacy), "utf8"),
    "PDF anterior",
  );
});

test("bloqueia vínculos duplicados e gravações que sobrescreveriam uma revisão", async (t) => {
  const { root } = await fixture(t);
  const catalog = await loadModels(root);
  const link = () =>
    linkChecklist(root, year, month, catalog.models[0].name, catalog.revision);
  const [first, second] = await Promise.allSettled([link(), link()]);
  assert.equal(first.status, "fulfilled");
  assert.equal(second.status, "rejected");
  if (first.status !== "fulfilled") return;
  const saved = await updateChecklist(
    root,
    year,
    month,
    first.value.revision,
    0,
    "checked",
  );
  await assert.rejects(
    updateChecklist(root, year, month, first.value.revision, 1, "checked"),
    /Recarregue/,
  );
  assert.deepEqual(await loadChecklist(root, year, month), saved);
  await assert.rejects(loadChecklist(root, year, ".."), /pasta mensal/);
});

const legacyChecklist = [
  "# Checklist de contas — Outubro de 2025",
  "Modelo: Fechamento",
  "- [x] Folha",
  "- **Não se aplica** — Anexo",
].join("\n");

const legacyModels =
  "# Modelos de checklist de contas\n\n## Fechamento\n\n- Folha\n- Anexo";

test("migra os três formatos, confere as baixas e mantém gravações concorrentes", async (t) => {
  const { root, file, directory } = await fixture(t);
  const modelFile = path.join(root, "Modelos de checklist.md");
  const paymentFile = path.join(root, ".accounts-recurring-payments.json");
  const notes = path.join(directory, "Notas.md");
  await writeFile(notes, "Anotações avulsas");
  const bill = {
    id: "1",
    description: "Internet",
    startMonth: month,
    endMonth: month,
    day: 10,
  };
  const settlement = {
    billId: bill.id,
    month,
    paidAt: "2025-10-10T00:00:00.000Z",
    receipts: [{ month, name: "recibo.pdf" }],
  };
  await Promise.all([
    writeFile(modelFile, legacyModels),
    writeFile(file, legacyChecklist),
    writeFile(
      paymentFile,
      JSON.stringify({ bills: [bill], settlements: [settlement] }),
    ),
  ]);

  const [catalog, checklist, payments] = await Promise.all([
    loadModels(root),
    loadChecklist(root, year, month),
    listMonthlyPayments(root, month),
  ]);
  assert.deepEqual(catalog.models, [
    { name: "Fechamento", items: ["Folha", "Anexo"] },
  ]);
  assert.deepEqual(checklist?.items, [
    { label: "Folha", status: "checked" },
    { label: "Anexo", status: "not-applicable" },
  ]);
  assert.deepEqual(payments[0].settlement, {
    ...settlement,
    receipts: [{ month, name: "recibo.pdf", missing: true }],
  });
  for (const source of [modelFile, paymentFile, file]) {
    await assert.rejects(readFile(source), { code: "ENOENT" });
  }
  assert.equal(await readFile(notes, "utf8"), "Anotações avulsas");
  assert.ok(checklist);
  await Promise.all([
    createRecurringBill(root, { ...bill, description: "Telefone" }),
    updateChecklist(root, year, month, checklist.revision, 0, "pending"),
    saveModels(
      root,
      [{ name: "Novo modelo", items: ["Outro item"] }],
      catalog.revision,
    ),
  ]);
  assert.equal((await listMonthlyPayments(root, month)).length, 2);
  assert.equal(
    (await loadChecklist(root, year, month))?.items[0].status,
    "pending",
  );
  assert.equal((await loadModels(root)).models[0].name, "Novo modelo");
});

test("preserva todos os arquivos legados se um deles não puder ser importado", async (t) => {
  const { root, file } = await fixture(t);
  const modelFile = path.join(root, "Modelos de checklist.md");
  await writeFile(modelFile, legacyModels);
  await writeFile(file, "Checklist ilegível");
  await assert.rejects(loadModels(root), /formato que o app não reconhece/);
  assert.equal(await readFile(modelFile, "utf8"), legacyModels);
  assert.equal(await readFile(file, "utf8"), "Checklist ilegível");
  await assert.rejects(readFile(path.join(root, ".config.json")), {
    code: "ENOENT",
  });
});

test("retoma a limpeza interrompida e preserva uma origem que diverge do JSON", async (t) => {
  const { root, file } = await fixture(t);
  const configFile = path.join(root, ".config.json");
  await writeFile(file, legacyChecklist);
  await loadModels(root);
  const config = JSON.parse(await readFile(configFile, "utf8"));
  config.migrationPending = true;
  await writeFile(configFile, JSON.stringify(config));
  const changed = legacyChecklist.replace("[x]", "[ ]");
  await writeFile(file, changed);
  await assert.rejects(loadModels(root), /divergem/);
  assert.equal(await readFile(file, "utf8"), changed);
  assert.deepEqual(JSON.parse(await readFile(configFile, "utf8")), config);

  await writeFile(file, legacyChecklist);
  assert.equal(
    (await loadChecklist(root, year, month))?.items[0].status,
    "checked",
  );
  await assert.rejects(readFile(file), { code: "ENOENT" });
  delete config.migrationPending;
  assert.deepEqual(JSON.parse(await readFile(configFile, "utf8")), config);
});

test("troca, desvincula e volta a vincular um modelo sem afetar os documentos do mês", async (t) => {
  const { root, directory, file } = await fixture(t);
  const document = path.join(directory, "relatorio.pdf");
  await writeFile(document, "relatório");
  const [first] = (await loadModels(root)).models;
  const second = { name: "Outro modelo", items: ["Novo item"] };
  const { revision } = await saveModels(root, [first, second], null);
  const linked = await linkChecklist(root, year, month, first.name, revision);
  const checked = await updateChecklist(
    root,
    year,
    month,
    linked.revision,
    0,
    "checked",
  );

  await assert.rejects(
    linkChecklist(root, year, month, second.name, revision, linked.revision),
    /Recarregue/,
  );
  await assert.rejects(
    unlinkChecklist(root, year, month, linked.revision),
    /Recarregue/,
  );
  await assert.rejects(
    linkChecklist(root, year, month, second.name, null, checked.revision),
    /Os modelos mudaram/,
  );
  assert.deepEqual(await loadChecklist(root, year, month), checked);

  const replaced = await linkChecklist(
    root,
    year,
    month,
    second.name,
    revision,
    checked.revision,
  );
  assert.equal(replaced.model, second.name);
  assert.deepEqual(replaced.items, [{ label: "Novo item", status: "pending" }]);
  assert.deepEqual((await loadYearChecklistProgress(root, year))[month], {
    state: "linked",
    resolved: 0,
    total: 1,
  });

  assert.equal(
    await unlinkChecklist(root, year, month, replaced.revision),
    null,
  );
  assert.equal(await loadChecklist(root, year, month), null);
  await assert.rejects(readFile(file), { code: "ENOENT" });
  assert.deepEqual((await loadYearChecklistProgress(root, year))[month], {
    state: "unlinked",
  });
  assert.deepEqual((await loadModels(root)).models, [first, second]);
  assert.equal(await readFile(document, "utf8"), "relatório");
  assert.equal(
    (await linkChecklist(root, year, month, first.name, revision)).model,
    first.name,
  );
});
