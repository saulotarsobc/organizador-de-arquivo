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
import { listDocuments } from "./archive";
import { describeImport, importDirectory, importFiles } from "./import-files";

const year = "Ano de Serviço - 2027";
const month = "2026-11";
const audit = "Auditoria 1 - Setembro a novembro";

async function fixture(t: TestContext) {
  const prefix = path.resolve(os.tmpdir(), "contas-import-test-");
  const root = await mkdtemp(prefix);
  t.after(async () => {
    assert.equal(path.dirname(root), path.dirname(prefix));
    assert.ok(root.startsWith(prefix) && root !== prefix);
    await rm(root, { recursive: true, force: true });
  });
  const directory = path.join(root, year, month);
  await mkdir(directory, { recursive: true });
  await mkdir(path.join(root, year, audit));
  const pdf = path.join(root, "scan.PDF");
  const arbitrary = path.join(root, "backup.qualquer");
  const extensionless = path.join(root, "LEIAME");
  await writeFile(pdf, "original pdf");
  await writeFile(arbitrary, "outro formato");
  await writeFile(extensionless, "sem extensão");
  const sources = new Map([
    [0, pdf],
    [1, arbitrary],
    [2, extensionless],
  ]);
  return { root, directory, sources, pdf };
}

test("importa para mês ou auditoria, copia o conteúdo e preserva qualquer extensão", async (t) => {
  const { root, directory, sources, pdf } = await fixture(t);
  assert.equal(await importDirectory(root, year, month), directory);
  const auditDirectory = await importDirectory(root, year, audit);
  await assert.rejects(importDirectory(root, year, "../2026-11"));
  assert.deepEqual(describeImport(pdf, 0), {
    id: 0,
    name: "scan.PDF",
    base: "scan",
    extension: ".PDF",
  });
  assert.deepEqual(
    await importFiles(auditDirectory, sources, [
      { id: 0, base: "Energia", type: "Comprovante" },
      { id: 1, base: "backup", type: "" },
      { id: 2, base: "Instruções", type: "" },
    ]),
    { saved: [0, 1, 2], issues: [] },
  );
  assert.equal(
    await readFile(
      path.join(auditDirectory, "Comprovante - Energia.PDF"),
      "utf8",
    ),
    "original pdf",
  );
  assert.equal(
    await readFile(path.join(auditDirectory, "backup.qualquer"), "utf8"),
    "outro formato",
  );
  assert.equal(
    await readFile(path.join(auditDirectory, "Instruções"), "utf8"),
    "sem extensão",
  );
  assert.equal(await readFile(pdf, "utf8"), "original pdf");
});

test("não copia nenhum arquivo quando algum nome conflita com o destino ou com a seleção", async (t) => {
  const { directory, sources, pdf } = await fixture(t);
  const existing = path.join(directory, "Já existe.pdf");
  await writeFile(existing, "não substituir");
  const result = await importFiles(directory, sources, [
    { id: 0, base: "JÁ EXISTE", type: "" },
    { id: 1, base: "backup", type: "" },
  ]);
  assert.deepEqual(result.saved, []);
  assert.match(result.issues[0].message, /Já existe/);
  assert.equal(await readFile(existing, "utf8"), "não substituir");
  const duplicates = await importFiles(
    directory,
    new Map(sources).set(3, pdf),
    [
      { id: 0, base: "Duplicado", type: "" },
      { id: 3, base: "duplicado", type: "" },
    ],
  );
  assert.deepEqual(duplicates.saved, []);
  assert.equal(duplicates.issues.length, 2);
  assert.deepEqual(await readdir(directory), ["Já existe.pdf"]);
});

test("bloqueia nomes reservados, caminhos e uma extensão acrescentada a um arquivo sem extensão", async (t) => {
  const { directory, sources } = await fixture(t);
  for (const base of ["NUL", "../outro", "x:fluxo", ""]) {
    const result = await importFiles(directory, sources, [
      { id: 0, base, type: "" },
    ]);
    assert.deepEqual(result.saved, []);
    assert.equal(result.issues.length, 1);
  }
  const result = await importFiles(directory, sources, [
    { id: 2, base: "0000-checklist.md", type: "" },
  ]);
  assert.deepEqual(result.saved, []);
  assert.equal(result.issues.length, 1);
  assert.deepEqual(await readdir(directory), []);
});

test("retorna o que foi salvo quando uma origem deixa de estar disponível", async (t) => {
  const { directory, sources } = await fixture(t);
  await rm(sources.get(1)!);
  const result = await importFiles(directory, sources, [
    { id: 0, base: "scan", type: "" },
    { id: 1, base: "backup", type: "" },
  ]);
  assert.deepEqual(result.saved, [0]);
  assert.equal(result.issues[0].id, 1);
  assert.deepEqual(await readdir(directory), ["scan.PDF"]);
});

test("aceita e identifica notas fiscais na pasta mensal", async (t) => {
  const { root, directory, sources } = await fixture(t);
  assert.deepEqual(
    await importFiles(directory, sources, [
      { id: 0, base: "Fornecedor", type: "NF" },
    ]),
    { saved: [0], issues: [] },
  );
  await writeFile(path.join(directory, "NF-e_2026.xml"), "XML");
  const documents = await listDocuments(root, year, month);
  assert.equal(documents.length, 2);
  assert.ok(documents.every(({ suggestedType }) => suggestedType === "NF"));
});
