import { MantineProvider } from "@mantine/core";
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { MonthlyPayment } from "../../../backend/accounts/recurring-payments";
import { MonthlyPaymentsButton } from "./MonthlyPayments";

const month = "2028-01";

function payment(id: string, paid: boolean): MonthlyPayment {
  return {
    bill: { id, description: id, startMonth: month, endMonth: month, day: 1 },
    month,
    dueDate: `${month}-01`,
    settlement: paid
      ? { billId: id, month, paidAt: `${month}-01T00:00:00Z`, receipts: [] }
      : null,
  };
}

function renderButton(rows?: MonthlyPayment[]) {
  return renderToStaticMarkup(
    <MantineProvider>
      <MonthlyPaymentsButton rows={rows} onClick={() => {}} />
    </MantineProvider>,
  );
}

test("o botão de contas mostra a fração paga do mês e o progresso correspondente", () => {
  const markup = renderButton([
    payment("Internet", true),
    payment("Luz", false),
  ]);

  assert.match(markup, /aria-label="Contas a pagar, 1 de 2 contas pagas"/);
  assert.match(markup, />1\/2</);
  assert.match(markup, /style="width:50%"/);
});

test("o botão indica conclusão apenas quando há contas e todas foram pagas", () => {
  const markup = renderButton([payment("Internet", true)]);

  assert.match(markup, />1\/1</);
  assert.match(markup, /style="width:100%"/);
  assert.match(markup, /data-complete="true"/);
});

test("o botão mostra apenas o ícone quando não há contas previstas", () => {
  const markup = renderButton([]);

  assert.match(markup, /aria-label="Contas a pagar, nenhuma conta prevista"/);
  assert.match(markup, /<svg\b/);
  assert.doesNotMatch(
    markup,
    /accounts-progress-action|>(0\/0|Contas a pagar)</,
  );
});

test("o botão não mostra um total antes de receber a lista do mês", () => {
  const markup = renderButton();

  assert.match(markup, /aria-label="Contas a pagar"/);
  assert.doesNotMatch(markup, />0\/0</);
});
