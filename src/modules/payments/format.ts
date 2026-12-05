export function paymentError(error: unknown) {
  if (error instanceof Error) {
    return error.message.replace(
      /^Error invoking remote method '[^']+': Error: /,
      "",
    );
  }
  return "Não foi possível concluir a operação.";
}

export function displayMonth(month: string) {
  const [year, number] = month.split("-");
  return `${number}/${year}`;
}

const reais = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function displayAmount(amountCents: number) {
  const centavos = String(amountCents % 100).padStart(2, "0");
  return reais
    .formatToParts(Math.trunc(amountCents / 100))
    .map(({ type, value }) => (type === "fraction" ? centavos : value))
    .join("");
}
