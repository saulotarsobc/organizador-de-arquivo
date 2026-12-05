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
