export const documentTypes = [
  "Comprovante",
  "Recibo",
  "Depósito de donativos",
  "Remessa",
  "NF",
  "S-24",
  "Folha de Contas (S-26)",
  "Relatório mensal (S-30)",
  "Transferência de fundos (TO-62)",
  "Extrato bancário",
  "Extrato de Betel",
  "Carta de agradecimento",
  "Transações",
  "Outro documento",
] as const;

export function importTarget(base: string, type: string, extension: string) {
  return (type ? `${type} - ${base.trim()}` : base.trim()) + extension;
}
