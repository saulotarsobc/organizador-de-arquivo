export const documentTypes = [
  "Comprovante",
  "Recibo",
  "Depósito de donativos",
  "Donativo eletrônico",
  "Remessa",
  "NF",
  "S-24",
  "Folha de Contas (S-26)",
  "Relatório mensal (S-30)",
  "Transferência de fundos (TO-62)",
  "Extrato bancário",
  "Extrato de Betel",
  "Carta de agradecimento",
  "Outro documento",
] as const;

export function parseDocumentType(description: string) {
  const separator = description.indexOf(" - ");
  const prefix = (
    separator < 0 ? description : description.slice(0, separator)
  ).toLowerCase();
  const type =
    prefix === "transações"
      ? "Remessa"
      : documentTypes.find((option) => option.toLowerCase() === prefix);
  return type
    ? { type, detail: separator < 0 ? "" : description.slice(separator + 3) }
    : null;
}

export function importTarget(base: string, type: string, extension: string) {
  return (type ? `${type} - ${base.trim()}` : base.trim()) + extension;
}
