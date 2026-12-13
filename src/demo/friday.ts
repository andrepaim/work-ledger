import type { Observation } from "../core/bank.ts";
import { emptyConversations } from "../core/conversation.ts";
import { ownSide } from "../core/ledger.ts";
import { centavos } from "../core/money.ts";
import { defaultProfile } from "../core/profile.ts";
import type { Records } from "../store/rows.ts";

// Invented data for the demonstration: the Friday of the design document, seen by the contractor, plus one receipt
// still to be reimbursed. Each reimbursement points at the receipt it repays, recorded as an item; none was read from a
// photo here, so none has evidence. No name, item, supplier or amount here is real.

export const demoBusiness = ownSide;

export const demoJob = "Reforma da cozinha";

const fromClient = { payer: "Cliente", receiver: demoBusiness, job: demoJob, origin: "bank", documents: [] } as const;
const owedByClient = { debtor: "Cliente", creditor: demoBusiness, job: demoJob } as const;

const bought = { job: demoJob, day: "2026-01-08", supplierTaxNumber: undefined, evidence: [] } as const;

/** The two Pix deposits, linked below to the single payment each one confirms. */
function deposit(transaction: string, time: string, description: string, amount: number): Observation {
  return {
    movement: {
      source: "saldo",
      transaction,
      account: "conta-demo",
      date: `2026-01-09T${time}:00.000Z`,
      amount: centavos(amount),
      direction: "in",
      description,
      bankDescription: "PIX RECEBIDO CLIENTE INVENTADO",
      counterparty: "Cliente Inventado",
      accountKind: "bank",
      rail: "PIX",
      classification: "income",
    },
    firstImport: "sexta",
    previous: [],
    missingSince: undefined,
  };
}

export const friday: Records = {
  ledger: {
    items: [
      {
        id: "nota-brita",
        ...bought,
        amount: centavos(480_00),
        description: "Brita 2 m³",
        supplierName: "Depósito Exemplo",
      },
      {
        id: "nota-areia",
        ...bought,
        amount: centavos(320_00),
        description: "Areia média 2 m³",
        supplierName: "Depósito Exemplo",
      },
      {
        id: "nota-cimento",
        ...bought,
        amount: centavos(150_00),
        description: "Cimento 50 kg",
        supplierName: undefined,
      },
    ],
    payments: [
      { id: "pix-reembolso", ...fromClient, amount: centavos(800_00) },
      { id: "pix-etapa-1", ...fromClient, amount: centavos(5_000_00) },
      {
        id: "dinheiro-eletricista",
        payer: demoBusiness,
        receiver: "Eletricista",
        job: demoJob,
        origin: "statement",
        statedDay: "2026-01-09",
        amount: centavos(1_200_00),
        documents: [],
      },
    ],
    obligations: [
      {
        id: "brita",
        ...owedByClient,
        amount: centavos(480_00),
        purpose: { kind: "reimbursement", item: "nota-brita" },
      },
      {
        id: "areia",
        ...owedByClient,
        amount: centavos(320_00),
        purpose: { kind: "reimbursement", item: "nota-areia" },
      },
      { id: "etapa-1", ...owedByClient, amount: centavos(5_000_00), purpose: { kind: "contract" } },
      {
        id: "cimento",
        ...owedByClient,
        amount: centavos(150_00),
        purpose: { kind: "reimbursement", item: "nota-cimento" },
      },
      {
        id: "instalacao-eletrica",
        debtor: demoBusiness,
        creditor: "Eletricista",
        job: demoJob,
        amount: centavos(1_200_00),
        purpose: { kind: "service" },
      },
    ],
    allocations: [
      { id: "reembolso-brita", payment: "pix-reembolso", obligation: "brita", amount: centavos(480_00) },
      { id: "reembolso-areia", payment: "pix-reembolso", obligation: "areia", amount: centavos(320_00) },
      { id: "pagamento-etapa-1", payment: "pix-etapa-1", obligation: "etapa-1", amount: centavos(5_000_00) },
      {
        id: "pagamento-eletricista",
        payment: "dinheiro-eletricista",
        obligation: "instalacao-eletrica",
        amount: centavos(1_200_00),
      },
    ],
    withdrawals: [],
    refunds: [],
    bankEvidence: [
      { id: "comprovante-materiais", source: "saldo", transaction: "brita-areia", payment: "pix-reembolso" },
      { id: "comprovante-etapa", source: "saldo", transaction: "etapa", payment: "pix-etapa-1" },
    ],
  },
  proposals: [],
  settlements: [],
  bank: {
    imports: [
      {
        id: "sexta",
        source: "saldo",
        from: "2026-01-09",
        to: "2026-01-09",
        accounts: [],
        at: "2026-01-09T18:00:00.000Z",
        availableUpTo: "2026-01-09T17:59:00.000Z",
        rows: 2,
        leftOut: { forecast: 0, pending: 0, otherCurrency: 0 },
        result: { added: 2, changed: 0, missing: 0, returned: 0 },
      },
    ],
    pendingCards: [],
    observations: [
      deposit("brita-areia", "14:40", "Reembolso de brita e areia", 800_00),
      deposit("etapa", "14:52", "Etapa 1 da cozinha", 5_000_00),
    ],
  },
  conversations: emptyConversations,
  readings: [],
  days: [],
  people: [
    { id: "Cliente", name: "Cliente Inventado", identifiers: [{ kind: "name", value: "cliente inventado" }] },
    { id: "Eletricista", name: "Eletricista Inventado", identifiers: [] },
  ],
  profile: defaultProfile,
};
