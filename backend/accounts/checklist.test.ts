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

const year = "Ano de Serviço - 2026";
const month = "2025-10";

async function fixture(t: TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), "accounts-checklist-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = path.join(root, year, month);
  await mkdir(directory, { recursive: true });
  return { root, directory, file: path.join(directory, checklistFilename) };
}

test("vincula uma cópia mensal e salva as três situações em Markdown", async (t) => {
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
  assert.match(
    await readFile(file, "utf8"),
    /- \[x\] Folha \(S-26\)\n- \*\*Não se aplica\*\* — Transferência\n- \[ \] Anexo/,
  );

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
  const { root, file } = await fixture(t);
  const catalog = await loadModels(root);
  const link = () =>
    linkChecklist(root, year, month, catalog.models[0].name, catalog.revision);
  const [first, second] = await Promise.allSettled([link(), link()]);
  assert.equal(first.status, "fulfilled");
  assert.equal(second.status, "rejected");
  if (first.status !== "fulfilled") return;
  const original = await readFile(file, "utf8");
  await writeFile(file, original.replace("- [ ]", "- [x]"));
  await assert.rejects(
    updateChecklist(root, year, month, first.value.revision, 1, "checked"),
    /Recarregue/,
  );
  assert.match(await readFile(file, "utf8"), /- \[x\] Recibos de donativos/);
  await assert.rejects(loadChecklist(root, year, ".."), /pasta mensal/);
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
