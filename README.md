<div align="center">
  <img src="branding/mark.svg" width="84" height="84" alt="A green ledger with a checked entry">
  <h1>Work Ledger</h1>
  <p><strong>What did the client pay for, and what do they still owe?</strong></p>
  <p>Match WhatsApp messages and receipts to bank transactions. Keep track of each job and each person you work with.</p>
  <p>
    <a href="https://github.com/andrepaim/work-ledger/actions/workflows/ci.yml"><img src="https://github.com/andrepaim/work-ledger/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build, tests and mutation testing"></a>
    <img src="https://img.shields.io/badge/Node.js-22.18%2B-0B6B4F" alt="Node.js 22.18 or later">
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-4C5A53" alt="MIT license"></a>
  </p>
  <p><a href="#try-the-demo"><strong>Try the demo</strong></a> · <a href="docs/usage.md">Import and review</a> · <a href="docs/development.md">Build from source</a></p>
</div>

It's Friday. A client has sent **R$ 5,800** for a kitchen renovation. How much was for the work itself? Which materials did they reimburse? Can you still ask them to cover the cement?

![The kitchen renovation job shows R$ 5,000 for the work, R$ 800 reimbursed, R$ 1,200 paid to the team and R$ 150 still to recover. The agreements below show which items have been paid.](screenshots/friday.png)

The contractor bought R$ 480 of gravel, R$ 320 of sand and R$ 150 of cement. The R$ 800 transfer covered the gravel and sand. **The cement is still open.** The other R$ 5,000 paid for the work. The electrician's R$ 1,200 appears separately as a cost the contractor reported.

Work Ledger is a local web app for small businesses that agree on work over WhatsApp and take payments in Brazilian reais. Its interface is in Brazilian Portuguese. The examples here use invented data from the [demo](src/demo/friday.ts) and [practice imports](docs/usage.md#practice-with-invented-data).

## See Work Ledger in action

### Ask who still owes you

Type **Quem me deve?** in the sidebar and press **?**. The demo shows the R$ 150 the client still owes. Open the client to see the cement reimbursement alongside the paid agreements. You can change the question's filters and recalculate from the same records.

![The answer to Quem me deve shows R$ 150 outstanding from Cliente Inventado, with editable filters for the person, job and period.](screenshots/owed.png)

### Check a receipt against the original

Open **Documentos** to see the image or PDF alongside what the model read. On the gravel receipt you can check the supplier, the date and the R$ 480 total, down to the printed line that supports each field.

![A fictional gravel receipt beside the extracted date, supplier, tax number and total, each with a source excerpt.](screenshots/receipt.png)

### Decide what goes on the job

In **A conferir**, Work Ledger asks whether the receipt belongs to the kitchen renovation. You can correct the details, register the purchase, decline it or come back later. In this practice import, the contractor sent two receipts and asked for R$ 800 back. Register the gravel receipt, then open **Pedidos** to check the messages and decide whether you owe the R$ 480.

![The reimbursement question shows the two receipts and the message asking for R$ 800, with the gravel and sand highlighted.](screenshots/reimbursement.png)

### Find the money at the bank

Choose **Dinheiro → Movimentos → Total → Entradas** to see incoming transfers across the imported period. Here the two Pix transfers add up to R$ 5,800. Transfers between your own accounts stay out of the income and spending totals.

![The two incoming Pix payments of R$ 5,000 and R$ 800. Three transfers between the owner's accounts are shown separately.](screenshots/pix.png)

Open a receipt or payment proof to see bank transactions close to its date for the same amount. You decide which transaction paid it. When a message explains how one payment covers several items, you can review the proposed split together.

### See what remains open

| Open | What you can do |
| --- | --- |
| **Hoje** | Check unexplained movements, review exact payment matches and see overdue charges and the next 14 days. |
| **Pessoas** | Follow a conversation alongside documents and payments. Record cash, review a statement and save a version of the agreed figures. |
| **Combinados** | Set up one payment, installments, monthly charges, a tab, a package or a shared cost. Trace paid amounts back to their evidence. |
| **Dinheiro** | See what is overdue, what falls due next and what still needs confirmation. |
| **Agenda** | Open a local calendar export and check which appointments have an outstanding balance. |
| **Obras** | Check receipts, payments and outstanding reimbursements for one job. |
| **Fontes** | See which chats and accounts need a refresh and run an import. |
| **Perfil do negócio** | Choose how you name your work, charge clients and close a period. |

## Try the demo

With **Node.js 22.18 or later** and npm installed, run the following in a terminal. The project pins Node.js 22.23.1 for development.

```sh
git clone https://github.com/andrepaim/work-ledger.git
cd work-ledger
npm ci
npm run demo
```

Open [Reforma da cozinha](http://127.0.0.1:4320/obras/3a7520526ea4e980e9d35c9af1798236) to explore the Friday summary. Try **Quanto entrou no total?** to see the two Pix payments, then open [Combinados](http://127.0.0.1:4320/combinados) to find the outstanding cement. The demo runs in memory without a WhatsApp archive, bank connection or ChatGPT account. Press **Ctrl+C** to stop it and discard the session.

To try the other screens, [run the practice imports](docs/usage.md#practice-with-invented-data). They give you a separate database with four documents, two receipts to review, seven posted bank transactions and a pending card purchase.

## Connect your own records

Set up the sources you need, run `npm run serve` and open [Fontes](http://127.0.0.1:4320/fontes) to import data. You can also import from the command line.

| Source | What Work Ledger uses |
| --- | --- |
| WhatsApp | **wacli** reads the conversation and dates you select and fetches attachments. |
| ChatGPT | Your own sign-in lets the model read documents and identify requests, payment notices and agreed amounts in the chat. Check its suggestions before confirming them. |
| Bank | **Saldo** supplies posted transactions in reais and pending card purchases in read-only mode. Pending purchases stay outside totals. |

[Import and review guide →](docs/usage.md) · [Source requirements →](docs/design.md#contracts-with-the-sources)

## Your data

The SQLite database, attachments and decisions stay on your computer. The browser app listens on `127.0.0.1` and serves its own fonts and pages. It has no login, so use it on a trusted computer. Work Ledger cannot send WhatsApp messages or initiate payments.

**AI reading sends unmasked documents and message text to OpenAI**, including up to five earlier messages for context when reading a day. Questions run locally by default. If you enable [optional question reading](docs/usage.md#search-and-ask-questions) and choose **Ler com ChatGPT**, the model receives the text of that question. The saved ChatGPT sign-in is a local, unencrypted file with owner-only permissions. Keep it out of backups. [Storage and sign-out →](docs/usage.md#keeping-the-sign-in)

## Build from source

After `npm ci`, run `npm run lint`, `npm test` and `npm run build`. GitHub Actions also runs mutation testing with a 100% threshold. The [development guide](docs/development.md) covers the pinned toolchain, local mutation runs and CI.

## Project references

- [Product design and implementation progress](docs/design.md)
- [Interface design](docs/interface.md)
- [Acceptance claims covered by tests](docs/acceptance.md)

## License and source

Work Ledger is available under the [MIT License](LICENSE). [Browse the source](src/).
