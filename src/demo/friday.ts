import { emptyBank } from "../core/bank.ts";
import { emptyConversations } from "../core/conversation.ts";
import { centavos } from "../core/money.ts";
import type { Records } from "../store/rows.ts";

// Invented data for the demonstration: the Friday of the design document, seen by the contractor, plus one receipt
// still to be reimbursed. No name, item or amount here is real.

export const demoBusiness = "Empreiteiro";

export const demoJob = "Reforma da cozinha";

const fromClient = { payer: "Cliente", receiver: demoBusiness, job: demoJob, origin: "bank" } as const;
const owedByClient = { debtor: "Cliente", creditor: demoBusiness, job: demoJob } as const;

export const friday: Records = {
  ledger: {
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
};
