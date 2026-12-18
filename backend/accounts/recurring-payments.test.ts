import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import {
  createRecurringBill,
  listMonthlyPayments,
  removeRecurringBill,
  reopenPayment,
  resolvePaymentReceipt,
  settlePayment,
} from "./recurring-payments";
import { withAccountsConfig } from "./config";

async function fixture(t: TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), "recurring-payments-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

const bill = {
  description: "  Internet  ",
  startMonth: "2027-12",
  endMonth: "2028-02",
  day: 31,
};

test("remove uma recorrência cadastrada por engano de todos os meses", async (t) => {
  const root = await fixture(t);
  const wrong = await createRecurringBill(root, bill);
  const other = await createRecurringBill(root, {
    ...bill,
    description: "Outra conta",
  });
  await removeRecurringBill(root, wrong.id);
  for (const month of [bill.startMonth, bill.endMonth]) {
    assert.deepEqual(
      (await listMonthlyPayments(root, month)).map(({ bill }) => bill.id),
      [other.id],
    );
  }
});

test("preserva recorrências com pagamentos fechados em qualquer mês", async (t) => {
  const root = await fixture(t);
  const created = await createRecurringBill(root, bill);
  const source = path.join(root, "recibo.pdf");
  await writeFile(source, "recibo");
  const paid = await settlePayment(
    root,
    created.id,
    bill.startMonth,
    [],
    [source],
  );
  await assert.rejects(
    removeRecurringBill(root, created.id),
    /pagamento fechado/,
  );
  assert.deepEqual(
    (await listMonthlyPayments(root, bill.startMonth))[0].settlement,
    { ...paid, receipts: [{ month: bill.startMonth, name: "recibo.pdf" }] },
  );
});

test("cadastra a recorrência com meses inclusivos e ajusta o vencimento em mês curto", async (t) => {
  const root = await fixture(t);
  const created = await createRecurringBill(root, bill);
  assert.equal(created.description, "Internet");
  assert.deepEqual(await listMonthlyPayments(root, "2027-11"), []);
  assert.deepEqual(await listMonthlyPayments(root, "2028-03"), []);
  for (const [month, dueDate] of [
    ["2027-12", "2027-12-31"],
    ["2028-01", "2028-01-31"],
    ["2028-02", "2028-02-29"],
  ]) {
    const payments = await listMonthlyPayments(root, month);
    assert.equal(payments.length, 1);
    assert.deepEqual(payments[0], {
      bill: created,
      month,
      dueDate,
      settlement: null,
    });
  }
});

test("mantém valor e dia independentes ao salvar e listar as contas do mês", async (t) => {
  const root = await fixture(t);
  const { startMonth, endMonth } = bill;
  const period = { startMonth, endMonth };
  const withoutDetails = await createRecurringBill(root, {
    ...period,
    description: "Água",
  });
  const onlyAmount = await createRecurringBill(root, {
    ...period,
    description: "Telefone",
    amountCents: 12550,
  });
  const onlyDay = await createRecurringBill(root, bill);
  const both = await createRecurringBill(root, {
    ...period,
    description: "Luz",
    day: 10,
    amountCents: 0,
  });

  for (const [month, lastDay] of [
    [startMonth, "31"],
    [endMonth, "29"],
  ]) {
    const payments = await listMonthlyPayments(root, month);
    assert.deepEqual(
      payments.map(({ bill, dueDate }) => [bill, dueDate]),
      [
        [both, `${month}-10`],
        [onlyDay, `${month}-${lastDay}`],
        [withoutDetails, null],
        [onlyAmount, null],
      ],
    );
  }
  assert.equal(onlyAmount.amountCents, 12550);
  assert.equal(both.amountCents, 0);
  assert.equal(withoutDetails.amountCents, undefined);
});

test("rejeita cadastros com período, descrição, dia ou valor inválidos", async (t) => {
  const root = await fixture(t);
  for (const update of [
    { endMonth: "2027-11" },
    { startMonth: "2027-13" },
    { description: " " },
    { day: 32 },
    { day: 2.5 },
    { amountCents: -1 },
    { amountCents: 1.5 },
    { amountCents: Number.MAX_SAFE_INTEGER + 1 },
  ]) {
    await assert.rejects(
      createRecurringBill(root, { ...bill, ...update }),
      /Informe/,
    );
  }
  assert.deepEqual(await listMonthlyPayments(root, "2027-12"), []);
});

test("fecha apenas o mês selecionado, misturando anexos existentes e novos", async (t) => {
  const root = await fixture(t);
  const created = await createRecurringBill(root, bill);
  const previous = path.join(root, "Ano de Serviço - 2028", "2027-12");
  await mkdir(previous, { recursive: true });
  await writeFile(path.join(previous, "boleto.pdf"), "existente");
  const source = path.join(root, "comprovante.pdf");
  await writeFile(source, "novo");
  const linked = { month: "2027-12", name: "boleto.pdf" };

  const closed = await settlePayment(
    root,
    created.id,
    "2028-01",
    [linked, linked],
    [source],
  );
  const links = closed.receipts.map(({ month, name }) => ({ month, name }));
  assert.deepEqual(links, [
    linked,
    { month: "2028-01", name: "comprovante.pdf" },
  ]);
  assert.equal(
    await readFile(
      path.join(previous, "..", "2028-01", "comprovante.pdf"),
      "utf8",
    ),
    "novo",
  );
  assert.equal(
    await readFile(path.join(previous, linked.name), "utf8"),
    "existente",
  );
  assert.deepEqual((await listMonthlyPayments(root, "2028-01"))[0].settlement, {
    ...closed,
    receipts: links,
  });
  assert.equal(
    (await listMonthlyPayments(root, "2027-12"))[0].settlement,
    null,
  );
  await assert.rejects(
    settlePayment(root, created.id, "2028-01", [linked], []),
    /já foi fechado/,
  );
});

test("acompanha a renomeação externa do comprovante em outro mês sem abrir um arquivo que tomou seu nome", async (t) => {
  const root = await fixture(t);
  const { id } = await createRecurringBill(root, bill);
  const month = "2028-01";
  const directory = path.join(root, "Ano de Serviço - 2028", bill.startMonth);
  await mkdir(directory, { recursive: true });
  const original = path.join(directory, "boleto.pdf");
  const renamed = path.join(directory, "001 - Comprovante.pdf");
  await writeFile(original, "recibo");
  await settlePayment(
    root,
    id,
    month,
    [{ month: bill.startMonth, name: "boleto.pdf" }],
    [],
  );

  await rename(original, renamed);
  await writeFile(original, "outros");
  assert.equal(await resolvePaymentReceipt(root, id, month, 0), renamed);
  assert.deepEqual(
    (await listMonthlyPayments(root, month))[0].settlement?.receipts,
    [{ month: bill.startMonth, name: path.basename(renamed) }],
  );
});

test("passa a rastrear comprovantes legados que ainda existem e sinaliza correspondências ambíguas", async (t) => {
  const root = await fixture(t);
  const { id } = await createRecurringBill(root, bill);
  const month = bill.startMonth;
  const directory = path.join(root, "Ano de Serviço - 2028", month);
  await mkdir(directory, { recursive: true });
  const original = path.join(directory, "recibo.pdf");
  const first = path.join(directory, "primeiro.pdf");
  const second = path.join(directory, "segundo.pdf");
  await writeFile(original, "recibo");
  await withAccountsConfig(root, async ({ payments }, save) => {
    payments.settlements.push({
      billId: id,
      month,
      paidAt: `${month}-01T00:00:00Z`,
      receipts: [{ month, name: path.basename(original) }],
    });
    await save();
  });
  await listMonthlyPayments(root, bill.endMonth);
  await rename(original, first);
  await writeFile(second, "recibo");
  await assert.rejects(
    resolvePaymentReceipt(root, id, month, 0),
    /não está mais disponível/,
  );
  assert.deepEqual(
    (await listMonthlyPayments(root, month))[0].settlement?.receipts,
    [{ month, name: path.basename(original), missing: true }],
  );
  await rm(second);
  assert.equal(await resolvePaymentReceipt(root, id, month, 0), first);
});

test("troca comprovantes sem estornar a baixa e reabre apenas o mês escolhido, preservando os arquivos", async (t) => {
  const root = await fixture(t);
  const { id } = await createRecurringBill(root, bill);
  const month = "2028-01";
  const directory = path.join(root, "Ano de Serviço - 2028", month);
  await mkdir(directory, { recursive: true });
  const old = { month, name: "antigo.pdf" };
  const replacement = { month, name: "correto.pdf" };
  await writeFile(path.join(directory, old.name), "antigo");
  await writeFile(path.join(directory, replacement.name), "correto");
  const closed = await settlePayment(root, id, month, [old], []);
  await settlePayment(root, id, bill.endMonth, [old], []);
  await assert.rejects(
    settlePayment(
      root,
      id,
      month,
      [{ month, name: "ausente.pdf" }],
      [],
      "edit",
    ),
    /não está disponível/,
  );
  assert.equal(
    await resolvePaymentReceipt(root, id, month, 0),
    path.join(directory, old.name),
  );

  const edited = await settlePayment(
    root,
    id,
    month,
    [replacement],
    [],
    "edit",
  );
  assert.equal(edited.paidAt, closed.paidAt);
  assert.equal(
    await resolvePaymentReceipt(root, id, month, 0),
    path.join(directory, replacement.name),
  );

  await reopenPayment(root, id, month);
  const [reopened] = await listMonthlyPayments(root, month);
  assert.equal(reopened.settlement, null);
  assert.deepEqual(reopened.reopenedReceipts, [replacement]);
  assert.ok((await listMonthlyPayments(root, bill.endMonth))[0].settlement);
  await assert.rejects(
    settlePayment(root, id, month, [old], [], "edit"),
    /pendente/,
  );
  await settlePayment(root, id, month, [replacement], []);
  assert.equal(
    (await listMonthlyPayments(root, month))[0].reopenedReceipts,
    undefined,
  );
  assert.deepEqual((await readdir(directory)).sort(), [
    old.name,
    replacement.name,
  ]);
});

test("mantém o pagamento pendente sem comprovante ou com um vínculo inválido", async (t) => {
  const root = await fixture(t);
  const created = await createRecurringBill(root, bill);
  const month = "2028-01";
  await assert.rejects(
    settlePayment(root, created.id, month, [], []),
    /comprovante/i,
  );
  await assert.rejects(
    settlePayment(
      root,
      created.id,
      month,
      [{ month, name: "../boleto.pdf" }],
      [],
    ),
    /disponível/,
  );
  assert.equal((await listMonthlyPayments(root, month))[0].settlement, null);
});

test("não sobrescreve arquivos nem fecha o pagamento se um comprovante novo falhar", async (t) => {
  const root = await fixture(t);
  const { id } = await createRecurringBill(root, bill);
  const month = "2028-01";
  const directory = path.join(root, "Ano de Serviço - 2028", month);
  await mkdir(directory, { recursive: true });
  const existing = path.join(directory, "comprovante.pdf");
  const source = path.join(root, "comprovante.pdf");
  await writeFile(existing, "existente");
  await writeFile(source, "novo");

  await assert.rejects(
    settlePayment(
      root,
      id,
      month,
      [],
      [source, path.join(root, "ausente.pdf")],
    ),
    /não pode ser anexado/,
  );
  assert.equal((await listMonthlyPayments(root, month))[0].settlement, null);
  assert.deepEqual(await readdir(directory), ["comprovante.pdf"]);

  const {
    receipts: [receipt],
  } = await settlePayment(root, id, month, [], [source]);
  assert.notEqual(receipt.name, "comprovante.pdf");
  assert.equal(
    await readFile(path.join(directory, receipt.name), "utf8"),
    "novo",
  );
  assert.equal(await readFile(existing, "utf8"), "existente");
});
