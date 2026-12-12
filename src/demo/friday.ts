import { emptyBank } from "../core/bank.ts";
import { emptyConversations } from "../core/conversation.ts";
import { centavos } from "../core/money.ts";
import { defaultProfile } from "../core/profile.ts";
import type { Records } from "../store/rows.ts";

// Invented data for the demonstration: the Friday of the design document, seen by the contractor, plus one receipt
// still to be reimbursed. Each reimbursement points at the receipt it repays, recorded as an item; none was read from a
// photo here, so none has evidence. No name, item, supplier or amount here is real.

export const demoBusiness = "Empreiteiro";

export const demoJob = "Reforma da cozinha";

const fromClient = { payer: "Cliente", receiver: demoBusiness, job: demoJob, origin: "bank", documents: [] } as const;
const owedByClient = { debtor: "Cliente", creditor: demoBusiness, job: demoJob } as const;

const bought = { job: demoJob, day: "2026-01-08", supplierTaxNumber: undefined, evidence: [] } as const;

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
    bankEvidence: [],
  },
  proposals: [],
  settlements: [],
  bank: emptyBank,
  conversations: emptyConversations,
  readings: [],
  days: [],
  people: [],
  profile: defaultProfile,
};
