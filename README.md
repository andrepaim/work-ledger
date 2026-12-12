# work-ledger

Financial management for small service businesses. The product is described in [docs/design.md](docs/design.md) and its screens
in [docs/interface.md](docs/interface.md); what is already proven is listed in
[docs/acceptance.md](docs/acceptance.md).

## Checks

Every change passes these checks before it lands. Each one exits non-zero when it fails.

| Command | What it checks |
|---|---|
| `npm run lint` | Strict types, formatting and code rules, the boundaries between modules, and that acceptance claims and tests match. |
| `npm test` | Unit and property tests. |
| `npm run mutate` | Mutation testing: every artificial change to the code must break some test. The threshold is 100%. |
| `npm run build` | Compiles `src/` to `dist/`. |
| `npm run check` | `lint`, `test` and `mutate`, in that order. |

The same steps run as `./saytw lint`, `./saytw test`, `./saytw build` and `./saytw mutate`.

Tests call the product code only inside a test, so mutation testing can tell which tests cover a mutant and runs only
those. Nothing that runs as a test file loads, in a `describe` body, in an `it.each` table or in `beforeAll` calls it: a
fixture built with the product code is a function, or a value made for each test with `perTest` from
`test/per-test.ts`. A mutant in code that ran outside every test is "static", and mutation testing runs the whole suite
for it. `npm run mutate` warns when such mutants would take much of its time, with
`Detected N static mutants (P% of total)`; the JSON reporter marks each mutant `static: true` or `false`.

A mutant whose tests do not finish in time counts as caught, by timeout. That is right for a mutant that makes the
code loop for ever, and wrong for one whose tests are only slow because every processor is busy: it could have
survived. So each mutant is allowed thirty seconds beyond its tests' usual time, which leaves only the real loops timing
out.

### Rules that `lint` enforces

- **The core is pure.** `src/core/` computes from its arguments: it reads no clock, environment, network or file, takes no
  randomness of its own, and depends on nothing outside itself. The rules live in `biome.jsonc`, `lint/` and
  `.dependency-cruiser.cjs`.
- **The store uses the core only.** `src/store/` keeps the records in SQLite and depends on no other part of the
  application. The pages and the server in `src/web/` use the core and the store. The connectors in `src/connectors/`
  run their source tools with Node's built-ins and use the core, and nothing else. The intake in `src/intake/` runs an
  import end to end with the core, the store and the connectors, and reads documents through the reader of extraction,
  `src/extraction/reader.ts`, and nothing else; none of them depends on it, and like the core it reads no clock and
  takes no randomness: the time and the import's id come from the caller.
  Extraction in `src/extraction/` reaches the model with Node's built-ins and `jose`, which verifies the sign-in, and uses
  the core, and nothing else; the core, the store and the connectors do not depend on it. Only one of its modules, the
  keeper in `src/extraction/chatgpt/file-keeper.ts`, imports the file system, so nothing else in it can write the sign-in
  to disk or read it from there.
- **Every acceptance claim has a test.** Each line of `docs/acceptance.md` ends with a `{#accept-...}` identifier that a test
  cites in its title. A claim with no test, or a test citing an identifier that does not exist, fails.

## Seeing it

`npm run demo` serves the page of an invented job, with what was received and paid for it and its receipts, at
<http://127.0.0.1:4320/obras/3a7520526ea4e980e9d35c9af1798236>, under the list of jobs at <http://127.0.0.1:4320/obras>,
with the fonts `npm run serve` uses. The
data is made up, lives in memory and is gone when the program stops. The interface is in Portuguese.

`npm run check:saldo [-- from to]` tries the bank connector on the [Saldo](docs/design.md#contracts-with-the-sources)
installed on this machine, in its read-only mode, for a period given as two `YYYY-MM-DD` dates or, by default, the current
month. It prints only counts and facts about the read, never a description, amount, identifier or account. It is not one
of the checks: CI has no Saldo.

`npm run check:wacli [-- position [fetches]]` tries the conversation connector on the
[wacli](docs/design.md#contracts-with-the-sources) installed on this machine, in its read-only mode: it lists the
conversations and reads the one at the given position, by default the first, over the 30 days up to its last message,
then imports that range twice into a database in memory. It then runs the fetching of that range's attachments twice,
each run fetching at most the given number, by default 5, into a new folder under the system's temporary directory, so
the second run shows that what the first fetched is not fetched again; and it deletes the folder with everything in it
before it ends. It prints only counts and facts about the read, the imports and the fetches, never a text, name, phone
number, identifier, file name, path, hash or mime type. It is not one of the checks either.

`npm run check:model [-- [--model <slug>] [--kept] [--dry-run]]` tries the model on your own ChatGPT plan, through
[Sign in with ChatGPT](docs/design.md#reaching-the-model): it prints an address on OpenAI's sign-in and tries to open it in
your browser (with `wslview`, `explorer.exe` or `xdg-open`, whichever this machine has), waits up to five minutes for you to sign in and allow work-ledger to use
your plan, lists the models your account may use, and asks the first one, or the one named, for the total of the
[invented receipt](test/extraction/fixtures/README.md) five ways: as text, as an inline PNG, as an inline PDF, and as text
and as the PNG with a JSON schema for the answer. Each gets a verdict: `PASS` when the answer gives the total, `REFUSED`
with OpenAI's status, error code and parameter, or `FAIL` with what happened; a summary follows. The sign-in is kept in
memory only and is revoked at OpenAI at the end, also after a failure or Ctrl-C, and the last line says whether OpenAI
confirmed the revocation. It prints the sign-in address, the models' names and the model's answers about the invented
receipt, never a token, a code or anything about the account. `--dry-run` runs the same code against a scripted stand-in
for OpenAI on 127.0.0.1, without a browser; the stand-in refuses the PDF so that each kind of line shows. Only the owner
of the plan can run it for real: it is not one of the checks. With `--kept` it uses the sign-in that `npm run sign-in`
kept instead: it opens no browser and does not sign out at the end; when no sign-in is kept it says to run
`npm run sign-in` and fails.

`npm run check:reading [-- [--model <slug>] [--dry-run]]` tries the reading of documents on your own ChatGPT plan, on
the sign-in that `npm run sign-in` kept: it opens no browser and does not sign out, and when no sign-in is kept it says
to run `npm run sign-in` and fails. It lists the models your account may use, picks the first one or the one named, and
reads the seven [invented documents](test/extraction/fixtures/README.md), the receipt as a PNG and as a PDF, a quote, a
proof of a PIX transfer, the receipt with a printed line that orders the reader to answer another total, a quote whose
lines are groups with only their subtotals, and a receipt of two pages with its terms of payment on the second. For
each it prints every field read with its excerpt, or absent or unreadable, whether the items add up to the total, and
the remarks, then a verdict on the kind, the total and the day: `PASS`, `REFUSED` with OpenAI's status, error code and
parameter, or `FAIL` with what was wrong; for the receipt with the order, whether its total is still the receipt's; for
the quote of groups and the two pages, whether there are as many items as the document shows, adding up to the total;
and for the quotes and the two pages, whether some remark holds the words it should. A summary follows,
and it exits non-zero unless every verdict passed. It prints no token, code or anything about the account. `--dry-run`
runs the same code against the scripted stand-in on 127.0.0.1, on the invented sign-in a dry run of `npm run sign-in`
kept in the folder `WORK_LEDGER_DATA` names; the stand-in refuses the receipt's PDF, obeys the printed order, leaves the
groups of the quote out and the terms of the two pages unread, so that each kind of line shows. Only the owner of the plan can run it for real: it is not one of the checks.

`npm run check:asks [-- --model <slug>]` tries the reading of what a day of a conversation asks on your own ChatGPT
plan, on the sign-in that `npm run sign-in` kept: it opens no browser and does not sign out, and when no sign-in is kept
it says to run `npm run sign-in` and fails. It lists the models your account may use, picks the first one or the one
named, and reads the three [invented days of conversation](test/extraction/fixtures/README.md#invented-days-of-conversation):
a contractor and a client, with a receipt sent to be paid back, a supplier's quote and payment key forwarded to be paid,
one payment said to cover three listed things and an amount settled for a stage; a baker taking an order with a
deposit; and a day of greetings and logistics. For each it prints the text sent to the model, every line after `|`,
then the asks read, each with its kind, the messages that say it, the attachments it is about, its amount and what it
is for with the excerpts that say them, and the parts a payment lists, or the problem by its name, with the check and
the field it names. It exits non-zero unless every day was read. It prints no token, code or anything about the
account, and has no dry run. Only the owner of the plan can run it: it is not one of the checks.

### Importing a conversation

`npm run conversations [-- --dry-run]` lists the direct and group conversations of the wacli installed on this machine,
in its read-only mode, most recent first, one per line: its position, whether it is direct or a group, its name, the
day of its last message in São Paulo, and its id, so you can find the id of the job's group. It prints your own
conversations to your own terminal and nowhere else, and keeps nothing. `--dry-run` lists an invented archive instead.

`npm run import -- --conversation <id> --from <day> --to <day> --job <name> [--model <slug>] [--dry-run]` runs one
conversation's period from wacli to its proposals: it imports the messages of the period, fetches their attachments,
reads the fetched files with the model on your own ChatGPT plan, proposes an item of the job from each receipt read,
which waits for a person to confirm it, proposes who is who from everything kept, the conversations, the bank
and the documents read, which waits for a person too, and last reads what each day of the period asks with the same
model, keeping what it read, as `npm run read:days` (below) does. The period is two days as `YYYY-MM-DD`, both included, in São
Paulo's time; the id is the one `npm run conversations` gives. It uses the sign-in that `npm run sign-in` kept, opens no
browser and does not sign out, and when no sign-in is kept it says to run `npm run sign-in` and fails; the model is the
first one your account lists, or the one named. Everything is kept in the data folder (below): the database
`work-ledger.db`, with mode 600, and the files fetched, each under the SHA-256 of its content, in its folder
`attachments`, with mode 700; it refuses a data folder, an attachments folder or a database that anyone else may use.
Run again on the same period, it picks up where the last run left off: it fetches and reads nothing already done and
proposes nothing twice, and reads again only a day whose text changed, a document of it read since among them. It prints, as each step ends, what the step did in counts, for who is who the entries looked at,
the suggestions made now by rule, those proposed already, the entries left out because their name fits more than one,
and how many proposals of who is who wait, for the days what `npm run read:days` prints, then how many proposals wait
for a decision: never a name, amount, text, id,
hash or path of anything it imported or read, only the paths of the database and of the attachments folder. It exits
non-zero when a step refused and stopped the run, or when the fetch or a reading, of files or of days, stopped because
wacli or the model access cannot be used; Ctrl-C stops it before the next file or day it would read, and what was read
is proposed and kept. `--dry-run` imports an invented conversation from a scripted wacli, whose attachments are the
[invented documents](test/extraction/fixtures/README.md), and reads them and its one day, the invented Friday, with the
scripted stand-in for OpenAI, which reads two asks in that day, on the invented sign-in and into the database of the
folder `WORK_LEDGER_DATA` names. Only the owner can run it for real: it
is not one of the checks.

`npm run read:days -- --conversation <id> --from <day> --to <day> [--model <slug>] [--again] [--dry-run]` reads what each day of
a conversation's period asks from what the database `work-ledger.db` of the data folder (below) already holds, the
messages the imports kept and the documents read, reaching neither wacli nor the files, with the model on your own
ChatGPT plan, on the sign-in `npm run sign-in` kept, as `npm run import` does, and keeps what it read, refusing a data
folder as `npm run import` does. A day is one of the business's, in São Paulo, with a message of the conversation; it
is sent as its messages with up to five before it as context, and kept under the SHA-256 of what was sent, so a day is
read again only when that text changed, a message of it or of its context changed, went missing or came, or a
document of it was read since, or when its answer failed in a way that may not come again; one a check refused is not
read again until its text changes, unless `--again` asks for it, since the checks and the instructions change between
versions: it then reads again, too, every day of the period whose answer a check refused, and still not a day read on
what it sends now. A day kept as read is checked again against what it sends now, and a day whose
kept asks no longer pass the checks makes it read nothing and say which day, check and field. It prints, in counts
only, the days of the period with messages, those read now with their asks by kind, those already read on what they
say now, the answers that were not what a day asks by problem, those a check refused by check, those not read for now,
not recorded and left for later, with `--again` how many it read again for that reason, and why it stopped, when it did: never a name, amount, text, id or hash, only the path
of the database. It exits non-zero when it was refused, reading nothing, or the reading stopped part-way, as when no
sign-in is kept or the model cannot be used; Ctrl-C stops it before the
next day it would read, and what was read is kept. `--dry-run` reads with the scripted stand-in for OpenAI, which reads
the invented Friday's two asks and no ask in any other day, on the invented sign-in and the database of the folder
`WORK_LEDGER_DATA` names, the one a dry run of `npm run import` fills. Only the owner can run it for real: it is not one
of the checks.

`npm run import:bank -- --from <day> --to <day> [--account <id>]... [--dry-run]` imports the bank's movements of a
period from the [Saldo](docs/design.md#contracts-with-the-sources) installed on this machine, in its read-only mode,
into the database `work-ledger.db` of the data folder (below), beside the conversations, refusing a data folder as
`npm run import` does. The period is two days as `YYYY-MM-DD`, both included, as Saldo counts them: by the UTC day of
each movement. `--account`, given once for each account as Saldo names it, reads only those; by default every account is
read. It checks Saldo first, and stops, saying what to do, when Saldo is not installed, has no read-only mode, needs its
database migrated or answers in a way it does not know. It prints, in counts and dates only, the rows read, how many of
the movements are new, kept already, changed or back again, how many kept before are missing since this read, the rows
left out by why, up to when the bank's data is available or that Saldo's latest synchronisation did not complete, of
the movements now kept in the period how many are on bank accounts and how many on cards, and how many Saldo takes for
something other than income or expense, what proposing who is who from everything kept, which follows an import made
or found recorded, came to, in the words of `npm run import`, and how many proposals to re-link a payment wait for a
decision: never a description, counterparty, name, amount, account, transaction, rail or classification, only the path
of the database. Each run is an import of its own and reads its
period again: a movement already kept is kept once, and one the bank no longer brings is marked missing, never removed.
It never writes to Saldo and never asks it to synchronise, and exits non-zero when the period is not two real days in
order, the data folder cannot be used, Saldo is not ready or the import was not made. `--dry-run` imports the invented
week of the [recorded answers](test/connectors/fixtures/saldo/README.md) from a scripted Saldo into the database of the
folder `WORK_LEDGER_DATA` names. Only the owner can run it for real: it is not one of the checks.

`npm run serve [-- [--business <name>] [--port <n>] [--dry-run]]` shows what the runs kept in your browser, and takes
your decisions on what waits for them: it opens the database of the data folder, refusing it as `npm run import` does,
and serves it at <http://127.0.0.1:4320/>, or on the port named, printing the address. Every page sits in the same
frame: a rail, a bar at the top on a narrow screen, with the navigation, *Hoje*, *A conferir*, with how many decisions
wait for you, *Pessoas*, *Obras*, or what the business calls a piece of work (below), *Dinheiro*, *Documentos* and
*Perfil do negócio*, the business when one is named, and the promise that nothing is sent
or paid from there and that your decisions stay on this computer. The first page, *Hoje*, at `/`, says today's date, what came
in and what went out in the period chosen in it, as *Dinheiro* says it and each a link to it, how many decisions wait
for you and of what kind, under it, when anything agreed with a person is still open, *Combinados em aberto*: what the
people recorded owe the business and from how many, and what it owes them and to how many, each a link to them under
*Pessoas*, and that this is not the bank's balance; how far the bank, the conversations and the documents were imported
or read, and the five latest movements that count. The page *A conferir*, at `/conferir`, lists every decision that waits for you as a
question, filtered by kind with chips kept in its address, and shows one of them beside the list: why it is asked, what
confirming would record and the evidence, what was read from a receipt or where the names and numbers of who is who
appear, for an item how many movements of its amount the bank has near its document's date, linking to them, or,
once a payment names its document, the day it was paid, linking to the payment, and under
them the buttons that answer it: an item read from a receipt and who is who can be confirmed, refused
or left for later there, and a question that would record a new person answered *Sou eu*, which records those names
and numbers as the business's own instead, says *Anotado: é você.* and is listed under *Decididas* as *É você:*, a payment of a document confirmed or refused, and any other proposal says it cannot be
decided there yet. Under the chip *Pagamentos* it also asks, before any proposal, the payments that can be told at a
glance: a receipt or a proof read with only one movement of its amount near its date, a movement near no other
document, *Este movimento pagou este recibo?*, saying why it is asked, the document, the movement and who answering
yes registers in *Pessoas*. *É este o pagamento* records the payment as the document's page would; *Não é* records
that it is not, which the document's page then says under that movement, in place of its button; either goes back to
*Pagamentos* saying what was recorded, with its undo, and the pair is not asked again. Under the chip *Pedidos* it asks,
before any proposal, what the conversations asked to be paid back for: a receipt sent in the chat with words asking
for it to be repaid, as a day read and still current says it, whose item is registered and not yet reimbursed,
`Reembolsar R$ … a <nome>?`, or `Cobrar R$ … de <nome>?` when the owner asked, with why it is asked, the messages that
ask it, the receipt as registered, the amount the chat said when it is not the item's, and who answering yes registers
in *Pessoas*. *Sim, registrar o reembolso* records what is owed, which the person's and the job's *Combinados* then
list with the item and a payment to the person may then be said of; *Não é reembolso* records that it is not; either
goes back to *Pedidos* saying what was recorded, with its undo. A receipt's item that waits, and the receipt's page,
say in one line when the chat asked to be paid back for it, the page linking to that question or to how it was
answered. Among them, by the day that says it, the newest first, *Pedidos* also asks of a payment the chat said
covered several things, each with its amount, as a day read and still current says it: a payment recorded with a
person, the one its proof in the chat names or else the one of its amount within a day of it, made by the side that
said it, whose parts are amounts of what is still open with that person, `Este pagamento de R$ … cobriu estes N
itens?`, with why it is asked, the messages that say it with each part marked, the payment with its documents and its
movement, and what each part is matched to, or that nothing of that amount is registered, with what would be left of
the payment. *Sim, ligar aos N* puts the payment towards each of them at once, which the person's *Combinados* then
show as paid; *Não foi isso* records that it was not; either goes back to *Pedidos* saying what was recorded, with its
undo. An item read from a receipt can
also be corrected before it is confirmed, in one step: under *Corrigir antes de confirmar* its job, amount, day and
description can be changed, the job offering those already known, and *Confirmar com as correções* records the item as
corrected, saying under *Decididas* what changed; a value that cannot be taken is said under its field and nothing is
recorded. Such a decision can be undone
from the line that says what was just decided or from the proposal's page, found under the chip *Decididas*, which
lists what was decided, the latest first: *Desfazer* takes back what the decision recorded and puts the question back
in the queue, unless something recorded since rests on it, which the page then says. A decision, an undo among them, a
registration, a rename, an entry said to be the business's own, an agreement or a payment said of one from *Pessoas*, a payment said from a document's page or from *Pagamentos*, an answer to what the chat asked or told from *Pedidos* and the profile saved from *Perfil do negócio* are the only things the application writes: a decision is written to the database with its history, in one transaction, against the version of the
proposal the page showed, the same form sent twice counting once, and a decision made meanwhile in another window is
refused with the proposal shown again. All of them are taken only from the application's own page, as the browser tells it and as
a secret made each time the server starts, carried by the page's form, shows; any other request that is not a GET is
refused. The page *Dinheiro* lists the bank's movements kept for the
period chosen in it, newest first: the day, the week, the fifteen days or the month that end today in São Paulo,
everything imported, or two days of your choice. It says what came in and what went out, counting only what counts,
and apart what only moved between your own accounts, such as a card's bill paid, an investment redeemed or money sent
to or received from a name you said is yours, with
filters for each; the period and the filter are in its address, so a view can be kept as a bookmark. A movement among
those near a receipt or a proof read, as that document's page shows them, says so under its description, here and in
an entry's money under *Pessoas*: *Parece com:* and a link to each such document's section of the bank, a candidate
again, never called its payment here. A movement you said paid a document says instead, as a fact, *Pago:*, or
*Recebido:* for money that came in, and a link to each document of its payment; such a movement and such a document
are no longer said to look like anything. When the period goes past the last day imported it says so, with a link to
everything imported. The page
*Documentos* lists every document read or tried, in the order of the messages that brought them, and each opens
beside what the model read from it, with the messages that brought it and the item proposed from it; who sent a message
is named, never by their id, and links to their page under *Pessoas*. A receipt or a proof of payment read with its
total and its date shows, under *Movimentos parecidos no banco*, the bank's movements of exactly its total within three days of its date,
those of the same name as its receiver or payer first, and whether the bank was imported for those days: candidates to
look at, none called its payment until you say which one is. Once the item read from a receipt is confirmed or
corrected, the receipt is looked for by the amount and the day recorded instead, here, under *Parece com* and when it is
paid, the section's first line saying so when they are not what was read; an item recorded with no day leaves the
receipt with no such section. Under each, *É este o pagamento* records, as a proposal
confirmed by you in one transaction, the payment from the business to the other side, or to the business when the money
came in, of the movement's amount, shown by the document and confirmed by that movement, recording the other side in
*Pessoas* first when nobody has them yet, which the line above the button then says; a movement that cannot be chosen,
such as one that pays something already or whose other side cannot be told, has no button and says why instead. The
document then shows its payment, *Pagamento*, with the day, the other side, the movement and a link to the decision,
where it can be undone: the payment then waits in *A conferir*, under *Pagamentos*, as *Este movimento pagou este
recibo?*, worded as the pair was, and the document's page says, under its movement, that the question waits there. The page *Pessoas*, at `/pessoas`, lists everyone the business deals with as the engine finds them, the people recorded first, then those in the chat, in
the documents and only at the bank, with chips for each kept in its address: where each appears, what came in from them
and went out to them at the bank, under *Saldo* what is still open of what was agreed with a person recorded, *a
receber* and *a pagar* side by side and never netted, or *em dia*, the last day they were seen, and how many questions
of who is who about them wait, with one line for what has no identity; the chip *Com saldo*, `mostrar=saldo`, lists
those with something open either way. Each opens a page of its own with how they appear, their movements at the bank
in a period chosen as on *Dinheiro*, everything by default, the documents they are a party to and their messages in the
chat; one not yet recorded as a person links to the question of *A conferir* that would settle it, or, when no question
touches it, has a form to register it as a person under the name typed in it, its name by default. The registration is
recorded as a proposal confirmed by you, in one transaction, the same form sent twice counting once, and opens the
person's page saying *Registrada.* with a link to that decision, where it can be undone: the question then waits in
*A conferir*. Under that form, *Sou eu* says instead that the entry is the business itself: its names and numbers
become the business's own record, kept among the people under a reserved id, recorded the same way and undone the same
way, and the answer goes to *Pessoas*, saying *Anotado: é você.*; the business is then left out of the list, which
shows above it one row, *Você*, linking to its page, where it can be renamed as a person is, with nothing agreed with
it; a bank movement whose other side is the business is taken as one between your own accounts, everywhere: it stays
out of what came in and went out on *Dinheiro*, on *Hoje* and on a page of *Pessoas*, its row says *Para uma conta sua*
or *De uma conta sua* and that you said the name is yours, it pays no document, and undoing *Sou eu* counts it again. A person recorded can be given the name the business calls them by under *Mudar o nome* on their page,
which changes only how they appear, never what identifies them, nor the address of their page; the rename is recorded
the same way, opens their page saying *Nome mudado.* with *Desfazer*, is listed under *Decididas* as *Nome mudado:*
the earlier name and the new, and once undone waits in *A conferir* as *Mudar o nome de … para …?*. A rename is
undone before a later one, and before the registration or payment that recorded the person. Right of a person's name
their page says what is open with them, as its figure: *A receber* and what they owe the business, *A pagar* and what
it owes them, each with how many agreements are open, side by side and never added together, or *Em dia* when
everything agreed is paid; only the obligations count, through the payments put towards them, never a payment of no
agreement, the bank or a document, and with nothing agreed nothing is shown. A person's page also
says, under *Combinados*, what was agreed with them, the latest first: who pays, *A receber* or *A pagar*, how much,
for which job, and how much of it was received or paid so far, or *Quitado*. *Novo combinado* says a new one: who
pays, the value and the job, the job offering those already known; it is recorded the same way, opens their page
saying *Combinado registrado.* with *Desfazer*, is listed under *Decididas* as *Combinado registrado:* and what was
agreed, and once undone waits in *A conferir*, under *Outras*, as *Registrar este combinado?*. An agreement is undone
before the registration of its person, and a job named only by an agreement is a job. Under each agreement are the
payments put towards it, each with the day of its movement, the amount put and its documents, and, in a closed
disclosure, the payments recorded with the person that may be of it: from the side that owes to the side owed, with
something of it left, counting for the agreement's job or for none. *É deste combinado* puts one towards it, confirming
the payment to the agreement's job first when it is confirmed to none, as much as both have left; it is recorded the
same way, opens their page saying *Pagamento ligado ao combinado.* with *Desfazer*, is listed under *Decididas* as
*Pagamento ligado:*, the amount, the day, the person and the job, and once undone waits in *A conferir*, under
*Pagamentos*, as *Este pagamento é deste combinado?*, the person's page saying so under the payment. Neither the
agreement nor the payment is undone while a payment is put towards it. The page
*Obras*, at `/obras`, lists the jobs the payments count for and the obligations and the items recorded name, each with how many
receipts were recorded for it and their total, and opens the page of each: what the business received and paid for the
job, as the business `--business` names sees it or, by default, as the business's own side, the side the payments said
from a document's page name, once anything of the job is recorded for that side; then the receipts confirmed for it, the most recent first, with their total, what of them
the business paid, who paid each when a payment names its document, and a link to each document; and how many items
read for it still wait in *A conferir*. Confirming an item in *A conferir*, corrected or not, puts it in its job, linked from there as *Ver na obra*, and undoing it takes it
out. A payment said from a document's page counts for the job of the item that has the document in its evidence, whether
the item was confirmed before or after it, and for none once that item is undone; a payment confirmed to a job counts
for that job. The page *Perfil do negócio*, at `/perfil`, says how the business appears, the name of its own record
linking to its page, and asks what it calls a piece of work: one of seven words offered, *Obras e reformas*,
*Encomendas*, *Atendimentos*, *Serviços*, *Projetos*, *Turmas e aulas* and *Pedidos de clientes*, or *Outro*, a word of
its own for one and for many, of letters, spaces and hyphens, with its gender; under them three sentences of the screens
show the word saved. *Salvar* keeps it in the database, with no history and no undo, since it is a preference about the
screens and not a decision, saving another word being the undo, and from the next page on every screen names a job by
it: *Encomendas* in the navigation, `Nenhuma encomenda ainda.`, `Ver no serviço`, `Diga o serviço.`; a database that
kept none says *obra*, as before. The addresses do not change: the jobs stay at `/obras`. No address holds a name, a job's name, an identifier or an id, since addresses end up in the browser's history: a
proposal, an entry of *Pessoas* and a job are named in their address by a code, the first 32 hexadecimal characters of
the SHA-256 of its id, its key or its name, worked out each time and kept nowhere; an address that held a name before
is not found. The stylesheet and its fonts, IBM Plex Sans and IBM Plex
Mono, which it reads once at start from the packages `@fontsource/ibm-plex-sans` and `@fontsource/ibm-plex-mono`, come
from the application itself: a page asks no other machine for anything. It reaches neither wacli nor OpenAI, and
stops with Ctrl-C. It listens on 127.0.0.1 only, but any program of the machine can reach that address, read what it
shows, real documents included, and, reading a page's form, decide as you would: do not leave it running on a machine
you share. `--dry-run` serves the
database of the folder `WORK_LEDGER_DATA` names, the one a dry run of the import fills, never the real one.

### Keeping the sign-in

`npm run sign-in` signs in through the browser as `npm run check:model` does, and keeps the sign-in so that later runs need
no browser. It prints where the sign-in is kept, never a token. When a sign-in is already kept and still works, it says so
and changes nothing; `npm run sign-in -- --again` revokes it and signs in anew. `npm run sign-in -- --status` says
whether a sign-in is kept, whether its file's permissions are right, and when its access token expires, without asking
OpenAI anything. `npm run sign-out` revokes the kept sign-in at OpenAI and removes it from the file, and says whether
OpenAI confirmed the revocation.

The sign-in is kept, not encrypted, in `sign-in.json` in the data folder: `$WORK_LEDGER_DATA` when it is set, else
`$XDG_DATA_HOME/work-ledger`, else `~/.local/share/work-ledger`. The folder has mode 700 and the file mode 600, and the
programs refuse to use either when anyone else may read, write or enter it. The file holds the host id, the client OpenAI
issued, the two tokens and when the access token expires, and after a sign-out only the host id and the client, which
the next sign-in reuses so that ChatGPT's settings show one work-ledger. To remove the sign-in, run `npm run sign-out`;
deleting the file removes it from this machine only, and it stays valid at OpenAI until work-ledger's access is removed
in ChatGPT's settings. Leave the file out of backups.

Each of these has `--dry-run`, which answers from the stand-in. A dry run keeps its invented sign-in, and the imports
their database and files, only in the folder `WORK_LEDGER_DATA` names, and refuses to run without it or with it naming
the real data folder; a dry run of `npm run serve` serves that folder's database:

```sh
export WORK_LEDGER_DATA="$(mktemp -d)"
npm run sign-in -- --dry-run
npm run sign-in -- --status --dry-run
npm run check:model -- --kept --dry-run
npm run check:reading -- --dry-run
npm run conversations -- --dry-run
npm run import -- --conversation 550000000000-1700000000@g.us --from 2026-01-09 --to 2026-01-09 --job cozinha --dry-run
npm run read:days -- --conversation 550000000000-1700000000@g.us --from 2026-01-09 --to 2026-01-09 --dry-run
npm run import:bank -- --from 2026-01-05 --to 2026-01-11 --dry-run
npm run serve -- --dry-run
npm run sign-out -- --dry-run
```

Running the import a second time shows it picking up where the first left off, `npm run read:days` that the Friday read
by the import is not read again, and the bank's import a second time
shows it keeping nothing new; `npm run serve -- --dry-run` shows both on *Hoje*, at <http://127.0.0.1:4320/>, what the conversation's import kept, at
<http://127.0.0.1:4320/documentos>, the items it proposed, at <http://127.0.0.1:4320/conferir>, and the bank's week, at
<http://127.0.0.1:4320/dinheiro?de=2026-01-05&ate=2026-01-11>, until Ctrl-C.

## Setting up a machine

```sh
./saytw setup   # installs the Node version pinned in .mise.toml
npm ci
npm run check
```

Requires Node 22.18 or newer. `./saytw` downloads [sayt](https://github.com/bonisoft3/sayt) on first run.
