# Import and review

[Project overview](../README.md) · [Development setup](development.md) · [Source requirements](design.md#contracts-with-the-sources)

Start with the [demo](../README.md#try-the-demo) to explore a completed example. For a hands-on trial with a
review queue, use the practice imports below. Run all commands from the repository root after `npm ci`.

## Practice with invented data

These commands put invented messages, files, readings and transactions in a new temporary directory. Scripted
versions of wacli, Saldo and the model answer locally. A dry run **writes to this practice directory**, and any
decisions you make there will persist. Use a separate terminal so the temporary `WORK_LEDGER_DATA` setting
doesn't affect later imports of your own records.

```sh
export WORK_LEDGER_DATA="$(mktemp -d)"
npm run sign-in -- --dry-run
npm run import -- --conversation 550000000000-1700000000@g.us --from 2026-01-09 --to 2026-01-09 --job 'Reforma da cozinha' --dry-run
npm run import:bank -- --from 2026-01-05 --to 2026-01-11 --dry-run
npm run serve -- --dry-run
```

1. In [Documentos](http://127.0.0.1:4320/documentos), open the first **Recibo**. Compare the R$ 480 total with the receipt.
2. In [A conferir](http://127.0.0.1:4320/conferir), find that purchase and choose **Registrar**. Check **Pedidos**
   for the related reimbursement question. **Decididas** keeps a history of your decisions.
3. In [Dinheiro](http://127.0.0.1:4320/dinheiro?periodo=total&filtro=entradas), choose **Total → Entradas** to see
   the two incoming Pix transfers. The invented bank week and the receipt examples are independent fixtures.
4. Press **Ctrl+C** to stop the server. Run `npm run sign-out -- --dry-run` in the same terminal when finished.

To inspect the scripted account or repeat the reading before signing out, try the commands below. The dry runs
of the two model checks deliberately include incorrect answers and refusals to demonstrate how failures look.

```sh
npm run sign-in -- --status --dry-run
npm run check:model -- --kept --dry-run
npm run check:reading -- --dry-run
npm run conversations -- --dry-run
npm run read:days -- --conversation 550000000000-1700000000@g.us --from 2026-01-09 --to 2026-01-09 --dry-run
```

Run the same imports again to see how previously read files, days and transactions are recognized. When refreshing
the [screenshots](../screenshots/), use only the in-memory demo for the Friday summary and *Quem me deve?*. Use a fresh practice
directory for the receipt, queue and bank screens. Capture *Pedidos* after registering the gravel purchase.
See [the screenshot checklist](development.md#refresh-the-tour) for the sequence.

## Use your own records

Use a trusted machine with a private data directory. The commands that follow use real sources unless you explicitly
pass `--dry-run`. For a conversation import, install and set up wacli and sign in with ChatGPT. For bank imports,
install and set up Saldo with read-only support. See the [connector contracts](design.md#contracts-with-the-sources)
for the expected versions and archive requirements.

**Before importing a conversation**, make sure you can share its contents with OpenAI. The import sends unmasked
documents, messages and up to five preceding messages for context when reading each day. The bank import runs
separately. [Privacy and operation](design.md#7-privacy-and-operation) describes which records leave the computer.

### Keeping the sign-in

Run `npm run sign-in` to authorize Work Ledger through your browser. It reuses a working sign-in and reports the
path to its file without printing the token. Later imports use that sign-in without opening a browser.

| Command | Action |
| --- | --- |
| `npm run sign-in -- --status` | Check for a stored sign-in, its permissions and the access token expiry without contacting OpenAI. |
| `npm run sign-in -- --again` | Revoke the current sign-in and authorize again. |
| `npm run sign-out` | Request revocation at OpenAI, report whether it was confirmed and remove the tokens from the file. |

Work Ledger uses the first available directory setting in this order. An empty or relative value fails the check.

1. `$WORK_LEDGER_DATA`
2. `$XDG_DATA_HOME/work-ledger`
3. `~/.local/share/work-ledger`

The data directory contains `work-ledger.db`, an `attachments/` directory and, after sign-in, `sign-in.json`.
The files are unencrypted. Work Ledger creates private directories with mode 700 and the database and sign-in file
with mode 600. It refuses access when another user has permissions on these paths. Keep this directory outside
the repository.

The sign-in file contains a host ID, the issued client, tokens and the access token expiry. Signing out keeps only
the host ID and client so that a new sign-in can reuse them. Deleting the file removes the local copy but leaves
the remote authorization in place. Use `npm run sign-out` or remove Work Ledger's access in ChatGPT settings.
For backups, stop the app and imports, keep the database and attachments together and **exclude `sign-in.json`**.

### Importing a conversation

```sh
npm run conversations
npm run import -- --conversation '<id>' --from 2026-01-05 --to 2026-01-11 --job 'Reforma da cozinha'
```

Replace `<id>` with the ID at the end of a line from `npm run conversations`. That command lists groups and direct
chats from the local wacli archive, newest first, with each conversation's position, type, name and last message
date. Keep that output private. The listing stores nothing. Use `npm run conversations -- --dry-run` for invented data.

Choose a job and an inclusive date range in São Paulo time. Add `--model <slug>` to choose a model. The default is
the first model your account lists. The import requires a saved sign-in.

1. Read the selected period from wacli and keep the messages in SQLite.
2. Fetch attachments and keep files in `attachments/` under their SHA-256 content hashes.
3. Read each eligible document using the selected model and propose an item for each receipt.
4. Look for names and identifiers that might refer to the same person across all sources.
5. Read the messages by day and keep the requests, payment notices and agreements they describe.

The command prints step counts and the database and attachment paths. Personal details stay out of the progress
report. Review the proposed items and identities in **A conferir**. A new run over the same dates picks up
unfinished work, reuses completed readings and avoids duplicate proposals.

Press **Ctrl+C** to stop before the next file or day. The import keeps what it already read and proposes the items
it can. If source access, model access or another required step stops the run, the command exits with a nonzero
status. Fix the reported issue and repeat the command.

### Read a period again

```sh
npm run read:days -- --conversation '<id>' --from 2026-01-05 --to 2026-01-11
```

This command uses messages and document readings already stored in SQLite. It needs the saved ChatGPT sign-in.
It opens neither wacli nor the original files. Use `--model <slug>` to override the default model.

Each day includes up to five preceding messages for context. A hash of the input identifies unchanged days. A
changed message, a missing message or a new document reading can make a day eligible for another reading.
Transient failures can be retried. Add `--again` to retry days whose answers failed validation even when their
input is unchanged. Successfully read days with unchanged input are still skipped.

The command reports counts by outcome and request type. If an existing reading fails revalidation, it stops
before reading more and identifies the day, check and field. Press **Ctrl+C** to stop before the next day.

### Import bank transactions

```sh
npm run import:bank -- --from 2026-01-05 --to 2026-01-11
```

The date range is inclusive and follows Saldo's **UTC** dates. By default the command reads every account.
Repeat `--account <id>` to restrict the import to specific accounts. This command works independently of ChatGPT.

Work Ledger checks that Saldo is installed, supports read-only access, needs no migration and returns a recognized
response. It never asks Saldo to synchronize or write. Each run reads the requested period again. Work Ledger
keeps posted BRL transactions, retains revisions and marks an absent transaction as missing. Pending BRL card purchases
appear separately until posted. Forecasts, other pending rows and foreign currencies are skipped.

The report includes the data path, source dates, account kinds, skipped and imported counts, suggested identities
and payments that need new bank evidence. It omits names, amounts, account IDs and transaction descriptions.
A refused import exits with a nonzero status.

For the scripted data, see the [bank responses](../test/connectors/fixtures/saldo/README.md) and
[documents and conversations](../test/extraction/fixtures/README.md).

## Review in the browser

```sh
npm run serve
```

Open [Hoje](http://127.0.0.1:4320/) or use the address the command prints. Set another port with
`npm run serve -- --port 4321`. The optional `--business <name>` names the business in the navigation and
selects its side for job totals. By default, the job uses the business's own side as recorded by the app.

**Use a trusted computer.** The server listens on `127.0.0.1` and requires no login. Other programs on the same
machine can read documents and submit decisions while it runs. Stop it with **Ctrl+C** when finished. The pages
and IBM Plex fonts are served locally. Opening the app leaves wacli and OpenAI idle.

### Hoje

Choose a period to see how much came in and went out. Each figure gives the number of movements still
unexplained. Select the figure to open **Dinheiro** for the same dates. The reimbursement line shows only
the part of incoming bank payments already allocated to expenses.

When a charge has a due date, **A receber** and **A pagar** show current open amounts. **Próximos vencimentos**
lists overdue charges and the next 14 days. Changing the bank period leaves these balances on today's date.
If all open charges lack dates, **Combinados em aberto** gives the amounts by direction and the number of
people involved. Check the source dates to see how far the imports reach.

### A conferir

Open a question to see why it appears, the evidence behind it and what a decision will record. The navigation
count shows how many questions await a decision. Choose a category to narrow the list.

![The pending R$ 480 gravel purchase and the choices to register it, decline or decide later.](../screenshots/review.png)

- **Itens de recibos** lets you register, decline or postpone a purchase. Use **Corrigir antes de confirmar** to
  change the job, amount, day or description. **Confirmar com as correções** records the corrected item.
  If any field is invalid, fix it before saving. The question also links to possible bank movements or a payment
  already recorded.
- **Quem é quem** lets you confirm, decline or postpone a proposed identity. For a new person who represents
  your own business, choose **Sou eu**.
- **Pagamentos** proposes a match when just one bank movement fits a receipt or payment proof and that
  movement fits no other document. Review the transaction, document and person that would be registered.
  Choose **É este o pagamento** or **Não é**. A declined pair stays visible on the document and won't be asked again.
- **Pedidos** brings together requests and agreements from messages. Open the question to check the exact
  messages and confirm what they mean. The app records the result locally. No decision sends money or messages.
- **Decididas** shows decision history, newest first. **Desfazer** reverses a decision and returns the question
  to the queue when nothing else depends on it. Reverse dependent decisions first.

A reimbursement question can appear after you register an item for which someone asked to be paid back.
Check who paid, who owes the money and how the requested amount compares with the registered receipt.
**Sim, registrar o reembolso** records the obligation. **Não é reembolso** dismisses it.

If a message explains a payment split, review each amount alongside the proposed matches and any remainder.
Confirming the split puts the payment toward those open amounts together. For an agreed amount identified in
the chat, check who pays and which job it belongs to before recording the agreement.

Decisions and their history are saved together. The app checks the page origin and form key. Submitting a decision
twice counts once, and an outdated form is refused if another window has already changed the proposal.

### Dinheiro

Choose a day, week, 15 days or month ending today in São Paulo, all imported records or a custom range. The
page lists movements newest first. Bookmark the filtered address to keep that view. Check the warning if your
chosen period goes beyond the last imported day.

Transfers between your own accounts, including credit card bill payments and investment redemptions, appear
separately from incoming and outgoing money. Use **Entre suas contas** to inspect them. **Parece com** links a
possible match to its document. **Pago** and **Recebido** identify confirmed links.

Use **Sugeridos** for unlinked movements with a single eligible document match or a proposed bank link you can
still confirm. Choose **Conferir** on a row to inspect the question in **A conferir**. **Sem explicação** shows
the remaining unlinked movements that count toward the totals. A row can still say **Parece com** when more
than one match is possible. Both filters keep the period totals at the top and sum the visible rows at the foot.

Under **Tudo** and **No cartão**, pending purchases are marked **Pendente**. They stay out of totals, matches
and payment evidence. Refresh the same period to pick up a purchase that posts or disappears. If the original
import only counted pending entries, import those dates again.

![The posted R$ 45 fuel purchase counts toward the card total. The pending R$ 152.90 purchase appears separately.](../screenshots/pending.png)

### Balances by due date

In **Dinheiro**, choose **A receber** for money owed to you or **A pagar** for what you owe. Expand the
agreement count next to a person to see the individual charges. The columns separate overdue amounts,
amounts due on the reference day or within the next seven days, later charges and amounts without a date.

The figures are **current open balances**. The period end sets the reference day for the columns. **Total**
uses today. **Chegou, a conferir** marks payments awaiting a decision. These amounts still count as open and
sit outside the other columns until you confirm where the payment belongs.

### Documentos

Open a document to compare the original with the fields, excerpts and remarks. The page also shows the messages
that brought it, links to the senders and any proposed item. The list follows the order in which the first
messages brought each file.

**Movimentos parecidos no banco** shows transactions of the same amount within three days of a receipt or
payment proof, prioritizing matching names. Check how much of the period the bank import covers. If you
corrected the receipt, matching uses the recorded amount and day. Without a recorded day, no match list appears.

Choose **É este o pagamento** to record the payment, its evidence and, if necessary, the other party. The page
explains when a movement is unavailable. A confirmed link appears under **Pagamento** with a link to its decision.
Undoing it returns the question to **A conferir → Pagamentos**.

### Search and ask questions

Use **Buscar ou perguntar** in the navigation. The magnifying glass searches names and aliases or finds
movements and documents for an exact amount such as `480,00`. Press **?** to ask a question in Portuguese.
The text stays out of the address.

| Ask in the Friday demo | What you can check |
| --- | --- |
| **Quanto entrou no total?** | Both Pix deposits, R$ 5,800 in all. |
| **Quanto recebi de Cliente Inventado?** | The deposits from this client. Under **Obra**, select *Reforma da cozinha* and choose **Atualizar** to see the R$ 5,000 for the work after excluding reimbursements. |
| **Quem me deve?** | The R$ 150 outstanding from the client, with a link to their page. |

Check the fields under **Entendi assim**. Change the subject, person, job or period and choose **Atualizar**.
A named month refers to the current year. For **A receber** and **A pagar**, a period filters today's open
balances by due date. It leaves out undated items. Choose **Total** to include those too. For messages in the practice data, try **O que foi dito sobre a brita?**.
The app can interpret common phrases and calculate answers locally.

For an optional second way to interpret the wording, start a signed-in server with
`npm run serve -- --question-model '<model-slug>'`, replacing the placeholder with a model your account
can access. Only **Ler com ChatGPT** sends the question text to OpenAI. Avoid putting sensitive details in
that text. The model suggests filters. Work Ledger matches them against your records and computes the figures
locally. This option is unavailable in the demo and dry runs.

### Fontes

Use **Fontes → Cobertura por conversa e conta** to see how far each import reached. Match the numbered
conversations and accounts to **Importações recentes** on the same page. These labels keep the source IDs private.
A read of **Todas as contas** covers every known account. The latest message, posting and pending card purchase
reflect activity still present. A quiet account can have an up-to-date import.

**Falta ler hoje** means no import run today included today’s date in São Paulo. Import the missing days through
today. If the latest such read reports **Sincronização anterior a hoje**, refresh the source first and repeat the
import. **Sincronização não informada** means the source supplied no usable sync time. The page uses saved reads
and makes no live connection check.

Each history row shows when the import ran, the period read and counts of new, changed, missing and returning
records. When enabled, [Agenda](#agenda) also has setup instructions here. Only opening Agenda reads the file.

When using `npm run serve`, **Fontes** also lets you run an import. Choose the dates and select **Importar extrato**
for all Saldo accounts. For a conversation, enter the ID from `npm run conversations`, name the job and confirm
that the model may read the messages, context and documents. Then select **Importar conversa**. The command
uses your saved sign-in and may take several minutes. Only one import can run at a time from this server.
A server started with `--dry-run` uses the practice imports for both forms. The in-memory demo offers neither form.

### Pessoas

Use **Conversa** to follow messages, documents and bank movements in order. In a group you see the other
participants too. The period above the conversation also filters **Dinheiro**. Follow **Responder em Pedidos**
to review a suggestion. After you answer, the same message links to your decision.

Filter by source or **Com saldo**. Each entry brings together the names, recent appearances, bank movements,
documents and questions about a party's identity. If you recognize an entry, resolve its pending identity
question or use **Registrar como pessoa**. **Mudar o nome** changes the displayed name while preserving identifiers.
The entry's address stays the same.

Use **Sou eu** for a name that belongs to your business. The business then appears separately as **Você**.
Movements between your accounts stay visible but are excluded from incoming and outgoing totals and cannot
pay documents. Undoing this decision restores their original treatment.

Under **Combinados**, use **Novo combinado** to say who pays, how much and for which job. Each agreement shows
how much has been paid and what remains. **É deste combinado** applies a recorded payment between the right
parties up to the smaller of its available value and the open amount. If the payment has no confirmed job,
that step also confirms its job.

When a confirmed payment has exactly enough left for a single open charge with the same person, direction
and job, **Hoje** links to **A conferir → Pagamentos**. Choose **Ver um por um** to review the amounts,
dates and installments, then confirm the group. If two charges or two payments fit, settle them individually.
A change to the group requires a fresh review. Each confirmed allocation has its own **Desfazer** in **Decididas**.

**A receber** shows what others owe you and **A pagar** shows what you owe them. These totals come from
agreements and the payments applied to them. They stay separate. **Em dia** means everything agreed with that
person has been paid. If there are no agreements, the balance stays blank.

Under **Em dinheiro**, open **Registrar em dinheiro** for cash payments. Choose who paid, enter the amount,
job and date, and optionally select an open agreement for that job in the same direction. The payment covers
up to the open amount. Any excess remains available. The job shows how much you declared without bank
confirmation. The payment and any allocation share one decision. **Desfazer** reverses both.

### Review and close a statement

On a recorded person's page, choose **Ver extrato**. The period at the top filters only the bank movements.
Under **Fechamento**, check all agreements with this person, grouped by job and direction. Each group shows
the amount agreed, the amount paid and the remainder. Follow a **Combinado** link to inspect its evidence.

![The Friday client's statement compares R$ 5,950 agreed with R$ 5,800 received and R$ 150 still open.](../screenshots/statement.png)

**Confirmar o fechamento** saves the displayed amounts as a version. You can review them under **Versões
confirmadas**. To revise a closed statement, enter a reason and choose **Reabrir**. Check the current lines
and confirm the new version. Earlier versions remain available. If the figures changed while you were on
the page, review the current values before confirming again.

### Combinados

Switch between **A receber** and **A pagar**. Open an agreement to trace the amounts applied to it. A payment
only reduces the balance once it has been applied to that agreement.

Use **Novo combinado** to set a due date and choose the charging method. Register the people first. Enable
additional choices under **Perfil do negócio**.

| Choice | What you enter |
| --- | --- |
| **Único** | One amount with one due date. |
| **Em etapas** | A total divided into monthly parts, the number of parts and the first due date. |
| **Mensal** | A monthly amount, the number of months and the first due date. |
| **Conta** | A purchase to add to the person's account for this job. |
| **Pacote** | A price for the whole set and the number of units. |
| **Rateio** | A total to share among at least two people. |

Open any charge to review the rest of its schedule, including linked payments. **Conta** shows the balance
after each purchase and payment. For **Pacote**, use **Registrar uso** to consume one unit or **Desfazer último uso**
to restore it. Both actions remain in the history and neither changes the agreed price.

**Em etapas** also shows the result for the job across all stages. It subtracts allocated costs from amounts
received for work. Pass-through reimbursements stay separate, and the calculation waits until every payment has
been identified. The optional cost and team modules control the two breakdowns.

### Obras

Open a job to see payments, obligations and registered receipts. The **Recibos registrados** section shows
purchases, amounts, available documents and known payers. Confirming a receipt adds the item to the job.
A payment linked to the document can follow the item's job even if the payment was recorded first. Undoing
the item removes that link to the job unless the payment has a confirmed job of its own.

### Perfil do negócio

Choose how the app refers to a job. Presets include *Obras e reformas*, *Encomendas*, *Atendimentos*,
*Serviços*, *Projetos*, *Turmas e aulas* and *Pedidos de clientes*. For **Outro**, provide singular and plural
forms of up to 30 characters using letters, spaces and hyphens, and choose the grammatical gender. Choose
**Salvar** to apply the preference across the app. Save another value to change it again. Addresses stay
the same, including `/obras`.

Under **Como você trabalha**, enter the words for the client and closing. Choose which agreement shapes you use,
optional modules and how often you close. Press **Salvar preferências** separately. Changing these choices preserves
the ledger and the work word.

### Agenda

Enable **Agenda** under **Perfil do negócio → Como você trabalha**, save the preferences and start the
server with a local UTF-8 iCalendar export. Replace the example path with your own.

```sh
npm run serve -- --agenda '/path/to/calendar.ics'
```

Open **Agenda** to see the week from Monday to Sunday. Each visit reads the file again, so replace the
export to refresh it. Work Ledger leaves both the calendar and the ledger unchanged. UTC times appear in
São Paulo time. Events with unsupported time zones, recurring events and duplicate event IDs are omitted.

To link an appointment, use the exact job name as the event title or set `X-WORK-LEDGER-JOB` in the export.
For example, `X-WORK-LEDGER-JOB:Reforma da cozinha` links to that job if it exists. The client and payment
status come from the job's agreements. Several appointments for one job count its balance once in today's summary.

## Checking the connections

These optional checks run outside CI. Use live checks only with your own accounts. `check:saldo`,
`check:wacli` and `check:asks` have no dry run.

### Saldo

`npm run check:saldo [-- from to]` checks the local Saldo installation in read-only mode. Pass two
`YYYY-MM-DD` dates or use the current month. The report contains counts and facts about the import.

### wacli

`npm run check:wacli [-- position [fetches]]` lists the conversations and reads the 30 days ending at the last
message in the selected conversation. The default is the first conversation. It imports twice into memory and
fetches attachments twice into a temporary directory, up to five per run by default. It reports counts without
message contents or identifiers and deletes the temporary directory before exiting.

### Model access

`npm run check:model [-- [--model <slug>] [--kept] [--dry-run]]` tests the total of the
[invented receipt](../test/extraction/fixtures/README.md) as text, PNG and PDF, then as text and PNG with a JSON
schema. It lists available models, uses the first or the one selected, and prints the answers and verdicts.

By default, the command prints the sign-in address, tries to open it in a browser and waits up to five minutes.
It keeps authorization in memory and requests revocation at the end, including after failure or Ctrl+C.
Check the final line for confirmation. `--kept` uses the stored sign-in and leaves it in place. `--dry-run`
uses a local stand-in that deliberately refuses the PDF.

### Document reading

`npm run check:reading [-- [--model <slug>] [--dry-run]]` uses the saved sign-in and checks seven
[invented documents](../test/extraction/fixtures/README.md). They include a PNG and PDF of the same receipt,
a quote, a Pix proof, a receipt with an instruction to ignore the total, a grouped quote and a two-page receipt.
The report shows extracted fields, excerpts, line totals, remarks and verdicts. Any failed verdict produces a
nonzero exit. The scripted dry run deliberately demonstrates a refused PDF, a misleading instruction,
missing groups and omitted payment terms.

### Conversation reading

`npm run check:asks [-- --model <slug>]` uses the saved sign-in and prints the input and results for
[three invented days](../test/extraction/fixtures/README.md#invented-days-of-conversation). The examples cover
a contractor's requests and a split payment, a bakery deposit and a day of greetings. Check the cited messages,
attachments, excerpts, amounts and individual parts. The command exits with a nonzero status if any day fails.
