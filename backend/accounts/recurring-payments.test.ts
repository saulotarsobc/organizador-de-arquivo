import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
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
  settlePayment,
} from "./recurring-payments";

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
    paid,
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
  assert.deepEqual(closed.receipts, [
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
  assert.deepEqual(
    (await listMonthlyPayments(root, "2028-01"))[0].settlement,
    closed,
  );
  assert.equal(
    (await listMonthlyPayments(root, "2027-12"))[0].settlement,
    null,
  );
  await assert.rejects(
    settlePayment(root, created.id, "2028-01", [linked], []),
    /já foi fechado/,
  );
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
