import type { Centavos } from "../core/money.ts";

/** An amount as it is written in Brazil: `R$ 5.800,00`. */
export function formatReais(amount: Centavos): string {
  const digits = Math.abs(amount).toString().padStart(3, "0");
  const reais = digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ".");
  return `${amount < 0 ? "-" : ""}R$ ${reais},${digits.slice(-2)}`;
}
