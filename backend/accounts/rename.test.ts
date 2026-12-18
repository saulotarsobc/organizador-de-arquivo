import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import {
  documentTypes,
  parseDocumentType,
} from "../../src/modules/accounts/document-types";
import { listDocuments } from "./archive";
import { withAccountsConfig } from "./config";
import {
  createRecurringBill,
  resolvePaymentReceipt,
} from "./recurring-payments";
import {
  applyNames,
  moveWithoutReplacing,
  previewNames,
  type NameDraft,
} from "./rename";

const year = "Ano de Serviço - 2027";
const month = "2026-10";
const preserve = (source: string): NameDraft => ({
  source,
  type: null,
  detail: "",
});

async function fixture(t: TestContext) {
  const prefix = path.resolve(os.tmpdir(), "contas-rename-test-");
  const root = await mkdtemp(prefix);
  t.after(async () => {
    assert.equal(path.dirname(root), path.dirname(prefix));
    assert.ok(root.startsWith(prefix) && root !== prefix);
    await rm(root, { recursive: true, force: true });
  });
  const directory = path.join(root, year, month);
  await mkdir(directory, { recursive: true });
  await writeFile(
    path.join(directory, "scan [original].PDF"),
    "conteúdo de teste",
  );
  await writeFile(
    path.join(directory, "002 - Recibo - Papel.pdf"),
    "outro documento",
  );
  const draft: NameDraft = {
    source: "scan [original].PDF",
    type: "Comprovante",
    detail: "Energia & água",
  };
  const receipt = preserve("002 - Recibo - Papel.pdf");
  return { root, directory, draft, receipt };
}

test("a prévia preserva a extensão e não altera arquivos", async (t) => {
  const { root, directory, draft, receipt } = await fixture(t);
  const before = await readdir(directory);
  const preview = await previewNames(root, year, month, [draft, receipt]);
  assert.deepEqual(preview, {
    changes: [
      {
        source: draft.source,
        target: "001 - Comprovante - Energia & água.PDF",
      },
    ],
    issues: [],
  });
  assert.deepEqual(await readdir(directory), before);
  const reordered = await previewNames(root, year, month, [
    receipt,
    preserve(draft.source),
  ]);
  assert.deepEqual(reordered, {
    changes: [
      { source: receipt.source, target: "001 - Recibo - Papel.pdf" },
      { source: draft.source, target: "002 - scan [original].PDF" },
    ],
    issues: [],
  });
});

test("reconhece Transações como Remessa e oferece Donativo eletrônico", async (t) => {
  const { root, directory, draft, receipt } = await fixture(t);
  const legacy = "003 - Transações - Recibo de outubro.pdf";
  const electronic = "004 - Donativo eletrônico.pdf";
  await Promise.all([
    writeFile(path.join(directory, legacy), "remessa"),
    writeFile(path.join(directory, electronic), "donativo"),
  ]);

  assert.ok(!documentTypes.some((type: string) => type === "Transações"));
  assert.ok(documentTypes.includes("Donativo eletrônico"));
  const documents = await listDocuments(root, year, month);
  assert.equal(
    documents.find(({ name }) => name === legacy)?.suggestedType,
    "Remessa",
  );
  assert.equal(
    documents.find(({ name }) => name === electronic)?.suggestedType,
    "Donativo eletrônico",
  );

  const parsed = parseDocumentType("Transações - Recibo de outubro");
  assert.deepEqual(parsed, { type: "Remessa", detail: "Recibo de outubro" });
  assert.deepEqual(parseDocumentType("Transações"), {
    type: "Remessa",
    detail: "",
  });
  const preview = await previewNames(root, year, month, [
    draft,
    receipt,
    { source: legacy, ...parsed! },
    { source: electronic, type: "Donativo eletrônico", detail: "Outubro" },
  ]);
  assert.deepEqual(preview.issues, []);
  assert.deepEqual(preview.changes.slice(1), [
    { source: legacy, target: "003 - Remessa - Recibo de outubro.pdf" },
    { source: electronic, target: "004 - Donativo eletrônico - Outubro.pdf" },
  ]);
});

test("bloqueia lista desatualizada, nomes existentes, caminhos e caracteres inválidos", async (t) => {
  const { root, directory, draft, receipt } = await fixture(t);
  const stale = await previewNames(root, year, month, [draft]);
  assert.match(stale.issues.join(), /lista de arquivos mudou/);
  await mkdir(path.join(directory, "001 - Comprovante - Energia & água.PDF"));
  const nameConflict = await previewNames(root, year, month, [draft, receipt]);
  assert.match(nameConflict.issues.join(), /já existe/);
  const invalid = await previewNames(root, year, month, [
    { ...draft, detail: "A/B?" },
    receipt,
  ]);
  assert.match(invalid.issues.join(), /caracteres inválidos/);
  const outside = await previewNames(root, year, month, [
    { ...draft, source: "..\\scan [original].PDF" },
    receipt,
  ]);
  assert.match(outside.issues.join(), /não está disponível/);
  await assert.rejects(previewNames(root, year, "..", [draft]), /pasta mensal/);
});

test(
  "a confirmação revalida a pasta e renomeia sem alterar o conteúdo",
  { skip: process.platform !== "win32" },
  async (t) => {
    const { root, directory, draft, receipt } = await fixture(t);
    const { changes } = await previewNames(root, year, month, [draft, receipt]);
    const target = path.join(directory, changes[0].target);
    await writeFile(target, "não sobrescrever");
    const raced = await applyNames(
      root,
      year,
      month,
      [draft, receipt],
      changes,
    );
    assert.equal(raced.changed.length, 0);
    await assert.rejects(
      moveWithoutReplacing(path.join(directory, draft.source), target),
    );
    assert.equal(await readFile(target, "utf8"), "não sobrescrever");
    assert.equal(
      await readFile(path.join(directory, draft.source), "utf8"),
      "conteúdo de teste",
    );

    const ordered = [draft, receipt, preserve(changes[0].target)];
    const next = await previewNames(root, year, month, ordered);
    const result = await applyNames(root, year, month, ordered, next.changes);
    assert.deepEqual(result, { changed: next.changes, issues: [] });
    assert.equal(
      await readFile(path.join(directory, next.changes[0].target), "utf8"),
      "conteúdo de teste",
    );
    assert.ok(!(await readdir(directory)).includes(draft.source));
    assert.equal(
      await readFile(path.join(directory, next.changes[1].target), "utf8"),
      "não sobrescrever",
    );
  },
);

test(
  "troca os lugares de arquivos com a mesma descrição sem sobrescrever",
  { skip: process.platform !== "win32" },
  async (t) => {
    const { root, directory, draft, receipt } = await fixture(t);
    const first = "001 - Recibo - Papel.pdf";
    await writeFile(path.join(directory, first), "primeiro documento");
    const { id } = await createRecurringBill(root, {
      description: "Conta com comprovante legado",
      startMonth: month,
      endMonth: month,
    });
    await withAccountsConfig(root, async ({ payments }, save) => {
      payments.settlements.push({
        billId: id,
        month,
        paidAt: `${month}-01T00:00:00Z`,
        receipts: [{ month, name: first }],
      });
      await save();
    });
    const order = [receipt, preserve(first), preserve(draft.source)];
    const review = await previewNames(root, year, month, order);
    assert.deepEqual(review.issues, []);
    const outcome = await applyNames(root, year, month, order, review.changes);
    assert.deepEqual(outcome, { changed: review.changes, issues: [] });
    assert.equal(
      await readFile(path.join(directory, first), "utf8"),
      "outro documento",
    );
    assert.equal(
      await readFile(path.join(directory, receipt.source), "utf8"),
      "primeiro documento",
    );
    assert.deepEqual(
      (await readdir(directory)).sort(),
      [first, receipt.source, "003 - scan [original].PDF"].sort(),
    );
    const [archived] = await withAccountsConfig(
      root,
      ({ payments }) => payments.settlements[0].receipts,
    );
    assert.equal(archived.name, receipt.source);
    assert.ok(archived.fingerprint);
    assert.equal(
      await resolvePaymentReceipt(root, id, month, 0),
      path.join(directory, receipt.source),
    );
  },
);
