# work-ledger: the interface

**Interface design · approved 10 December 2026**

The design of the product's screens. The owner approved it on 10 December 2026 on a clickable prototype holding three
invented businesses; section 6.9, the question bar, was added that day and waits for the owner's look. Sections 1 to 10
are the design as the prototype shows it; sections 11 to 14 say how it becomes the product, in what order, on what in
the engine, and what is still open. Interface text is in Brazilian Portuguese; this document is in English and quotes
the Portuguese labels exactly as they must appear. The product's rules and architecture are in [design.md](design.md).

## 1. Who it is for, and the one job

Any small business that talks to its clients and suppliers on WhatsApp and gets paid, and pays, by bank transfer (PIX): a
renovation contractor, someone who bakes to order, a school-van driver, a repair technician, a tutor. The owner is the
operator. They have no time to type records.

The product reads the conversations and the bank statement, proposes what each piece of money was for, and the owner
confirms. From that it answers four questions, the same for every business:

1. **Quem me deve?** Who owes me?
2. **Para quem eu devo?** Whom do I owe?
3. **Que dinheiro é este?** What was this transfer for?
4. **Quanto ficou comigo neste trabalho?** What did I keep on this piece of work?

The interface's single job: **let the owner clear a short list of decisions, and then trust every number they see.**

## 2. Principles

1. **People first.** The owner remembers "a Marina", not an invoice number. A person's page is the file: the chat, what was
   agreed, the money, the documents, in one place.
2. **Every amount opens.** Any figure on any screen opens the evidence behind it: the message, the document beside what was
   read from it, the bank line. Nothing is a dead number.
3. **Four kinds of truth, always visible.** *No banco* (the bank statement shows it), *Comprovante* (a transfer known
   only from a proof someone posted; the bank badge wins once the statement shows it), *Declarado* (a person only said
   so, such as cash or a message), *Sugerido* (the product proposes it and waits for a decision). A suggested amount
   never looks confirmed, and **a figure counts only what is confirmed, showing beside it what is waiting**: money that
   arrived always counts in *Entrou* and *Saiu*, but what it pays, and so what anyone owes, follows confirmed links
   only, with a second line in the ask style saying what confirming would do ("R$ 380,00 já chegaram e esperam
   conferência"). **Money that arrived is never called overdue**: a part fully covered by waiting money reads
   *a conferir*, overdue totals count only what is overdue and not covered, and the aging tables give covered amounts
   their own first column, *Chegou, a conferir*.
4. **Decisions, not data entry.** The daily use is the queue *A conferir*. Exact matches are confirmed in bulk; doubtful
   ones are one clear question each, with the answer pre-filled.
5. **The trade is a profile.** The structure never changes. The words (obra, encomenda, aluno), the shapes of agreement in
   use, the closing rhythm and optional modules are settings.
6. **Money that is not income is never added to income.** Deposits to return and costs passed on to a client are shown
   apart. No screen adds received and paid into one "profit".
7. **Read-only towards the world.** The product never sends a message or moves money. Say so where it reassures.

## 3. The model the interface shows

- **Pessoa**: a client, a supplier, or someone on the team. Roles are tags; one person can have several. A person has
  aliases: the name on WhatsApp, the names that appear on transfers ("também paga como").
- **Combinado** (agreement): what was promised, for how much, with whom. It has a direction (*a receber* from a client, *a
  pagar* to a supplier or the team) and one of six shapes:
  | Shape | Label | What it is |
  |---|---|---|
  | single | **Único** | one thing, one price, maybe a date and a deposit (*sinal*) |
  | staged | **Em etapas** | amounts tied to steps or dates agreed up front |
  | recurring | **Mensal** | the same amount every month until stopped |
  | pack | **Pacote** | pay for N, use them over time |
  | tab | **Conta** | many small things add up, paid now and then |
  | pool | **Rateio** | many payers towards one thing |
  A combinado has **parts** (a stage, a month, the deposit and the balance, a payer's share). A part becomes owed when
  its fact happens (delivered, the month turned, the stage was charged).
- **Movimento**: money in or out. Origin: *No banco*, *Declarado*.
- **Ligação** (allocation): a movement, or a piece of one, applied to a part. One transfer can cover several parts; one part
  can be paid by several transfers. State: *confirmada* or *sugerida*.
- **Custo**: a purchase or a payment to someone, tied to a combinado. A cost may be **repassado** (charged back to the
  client: it creates an amount to receive) or **seu** (the business's own cost).
- **Evidência**: a message, a document (with what was read from it), a bank line, a calendar entry.
- **Pendência** (queue item): one decision.

## 4. Navigation

A left rail, fixed, 240 px wide. Below 900 px it becomes a top bar with a menu button that opens the same list.

```
[business name ▾]            ← opens the profile switcher (section 9)
[ Buscar ou perguntar…  /]   ← find and ask, one field (section 6.9)

Hoje
A conferir            (7)    ← count of open decisions, amber
Pessoas
Combinados                   ← labelled with the profile's word: "Obras", "Encomendas", "Mensalidades"
Dinheiro
Agenda                       ← only when the profile has the Agenda module

Fontes                       ← separated, at the bottom group
Perfil do negócio

"Não enviamos mensagens nem fazemos pagamentos. Suas decisões ficam neste computador."      ← small, muted, at the very bottom
```

In the prototype, routes are plain hashes (`#hoje`, `#conferir`, `#pessoas`, `#combinados`, `#dinheiro`, `#agenda`,
`#fontes`, `#perfil`) and a selected person, combinado or decision is in-page state. In the product each is a page with
its own address (section 11).

A **period control** sits in the header of *Hoje* and *Dinheiro*: a segmented control `Dia · Semana · 15 dias · Mês · Total ·
Outro` with the resolved range beside it ("05/01 a 09/01/2026"); *Outro* reveals two date inputs. It really filters: every
figure is computed from the data for the chosen range. "Today" in the prototype is fixed (section 10).

**Buscar ou perguntar** is one field for finding a thing and for asking a question; section 6.9 specifies it. Finding
matches people by name or alias and movements and documents by amount: typing `120` finds the R$ 120,00 transfer.

**The evidence drawer** is one component used everywhere. Any amount, chip or row with evidence opens it from the right
(440 px; full width on a phone), over the page, closable with Esc and a close button, focus trapped while open. It shows:

- a title naming the fact ("PIX recebido, R$ 800,00, 09/01/2026");
- the truth badge (*No banco* / *Declarado* / *Sugerido*);
- the evidence, one block each: a **document** as a paper mock (monospace text on a paper-coloured card, drawn in HTML)
  beside **O que foi lido** (field, value, and under it the excerpt of the document that says it, in a quoted style); a
  **message** as a chat bubble with sender and time; a **bank line** as a statement row;
- **Usado em**: where this money or document is applied, each a link.

## 5. Visual system

One visual world, light only: **ledger paper**. A pale green-grey ground like accounting paper, white sheets on it, figures
in a monospace face, hairline rules. Calm and exact; colour is reserved for state.

```css
:root {
  /* layout: a fixed rail, a content column of at most 1180px, an evidence drawer from the right */
  --paper: #EEF2EC;        /* ground */
  --sheet: #FFFFFF;        /* surfaces */
  --sheet-2: #F7F9F6;      /* table heads, quiet fills */
  --ink: #13211B;          /* text */
  --ink-2: #4C5A53;        /* secondary text, 4.5:1 on paper and sheet */
  --rule: #D5DDD4;         /* hairlines */
  --accent: #0B6B4F;       /* the one brand colour: primary buttons, links, the current nav item */
  --accent-soft: #DCEFE6;
  --receive: #1D5FB8;      /* a receber / me deve */
  --receive-soft: #E3EDFB;
  --pay: #A8500A;          /* a pagar / devo */
  --pay-soft: #FBEBDB;
  --ask: #7A5600;          /* sugerido, a conferir */
  --ask-soft: #FCF1CF;
  --font-ui: "IBM Plex Sans", system-ui, sans-serif;
  --font-num: "IBM Plex Mono", ui-monospace, monospace;
  color-scheme: light;
}
```

- **Type.** IBM Plex Sans for everything, IBM Plex Mono for every amount, date in a table and document mock. Scale: 12,
  13, 14 (base in tables), 15 (body), 18, 22, 28 (page figures). Headings weight 600; no all-caps headings; section labels
  are 12 px, weight 600, `--ink-2`, sentence case. `text-wrap: balance` on headings. The application serves the two families
  itself (weights 400, 500, 600 for Sans; 400, 500 for Mono), since a page loads nothing from outside the machine; the
  prototype loaded them from Google Fonts.
- **Amounts.** `R$ 1.234,56`, the `R$` in `--ink-2` at a smaller size, the number in Plex Mono, tabular, right-aligned in
  tables. Direction is said with words and a sign in the *Dinheiro* table (`+` in, `−` out), never by red and green.
  *A receber* uses `--receive`; *a pagar* uses `--pay`; both also carry their words.
- **Truth badge.** A small pill with an icon and the word: *No banco* (solid check, ink on `--sheet-2`), *Declarado*
  (outlined pill, a small speech mark), *Sugerido* (`--ask` on `--ask-soft`, a small open circle). Same component everywhere.
- **Shape tag.** A small outlined tag with the shape's label (Único, Em etapas, Mensal, Pacote, Conta, Rateio).
- **Person.** A 28 px circle with initials, tinted from a fixed set of six quiet tints chosen by the name, then the name.
  Role tags (cliente, fornecedor, equipe) are muted text after the name, not pills.
- **Surfaces.** Sheets are white with a 1 px `--rule` border and a 10 px radius; no shadows except the drawer, the search
  panel and dialogs. Tables are ruled like ledger paper: a hairline under every row, head on `--sheet-2`, row height 44 px,
  the whole row a target where it opens something, with a visible hover and focus state.
- **Buttons.** Primary: `--accent` fill, white text, 40 px high, radius 8. Secondary: white, 1 px `--rule` border. Quiet:
  text only in `--accent`. One primary per view.
- **Icons.** Inline stroke SVG, 16 or 18 px, 1.6 stroke, only where they speed recognition (nav, badges, evidence kinds,
  close). No emoji.
- **Spacing.** An 8 px grid. Page padding 32 px (16 px on a phone). 24 px between blocks, 12 px inside them.
- **Motion.** The drawer slides 160 ms; a decided queue item collapses 160 ms. Nothing else moves. Respect
  `prefers-reduced-motion`.
- **Focus.** A 2 px `--accent` outline with 2 px offset on every interactive element.

## 6. Screens

### 6.1 Hoje (`#hoje`)

Purpose: in ten seconds, where the business stands and what needs the owner.

- **Header.** Title "Hoje", under it the date in words ("sexta-feira, 9 de janeiro de 2026"). Right: the period control.
- **Four figures**, one row (two by two below 900 px, stacked on a phone). Each is a sheet that is a link:
  | Label | Figure | Second line | Goes to |
  |---|---|---|---|
  | Entrou | total in, period | "N movimentos · X ainda sem explicação" | Dinheiro, Movimentos |
  | Saiu | total out, period | same pattern | Dinheiro, Movimentos |
  | A receber | open amount owed to the business, in `--receive` | "de N pessoas · X vencido" | Dinheiro, A receber |
  | A pagar | open amount the business owes, in `--pay` | "a N pessoas · X vence esta semana" | Dinheiro, A pagar |
  Under the row, one quiet line when it applies: "Dos R$ 5.800,00 que entraram, R$ 800,00 são repasse de material e não
  são receita." (pass-through and deposits to return; computed).
- **Two columns** (stack below 1100 px):
  - Left, wide: **A conferir** preview. If there are exact matches, a banner first: "5 pagamentos batem exatamente com o
    combinado." with the button **Confirmar os 5** and a quiet "Ver um por um". Then the three most important decisions as
    compact cards: the question as a sentence, one line of why, the primary action and "Abrir". A link "Ver todas (N)".
    When the queue is empty: "Nada a conferir. Tudo o que entrou e saiu está explicado." with a quiet check mark.
  - Left, below: **Próximos vencimentos**: one list mixing what is due to the business and by the business in the next
    14 days and what is overdue, sorted by date: date, person, what, amount coloured by direction, a muted "vencido há 3
    dias" where it applies.
  - Right, narrow: **Fontes**: each source with how far it covers ("WhatsApp: até hoje, 08:58", "Banco: até ontem",
    "Agenda: até hoje"), a warning style when a source is behind, and a link to Fontes. Then **Últimos movimentos**: the
    five latest, each with person, amount, what it was linked to and its truth badge.

**As built.** The two balance cards show the current open amounts as soon as any open charge has a due date.
They use the same seven-day window and proposed shares as *Dinheiro* on *Total*, with a separate amount for charges
without a date. Selecting a past bank period changes *Entrou* and *Saiu* only. *Próximos vencimentos* includes today
and the following fourteen days, plus all earlier open charges with a date. Suggested payments link to *A conferir*
and only the uncovered remainder can be overdue. With no dated open charges, *Combinados em aberto* retains the two
directions and the link to people with open balances when applicable.

### 6.2 A conferir (`#conferir`)

Purpose: clear the queue fast and safely. This is the product.

- **Header.** "A conferir", the count, and filter chips by kind: *Tudo*, *Dinheiro sem explicação*, *Pagamentos*,
  *Documentos*, *Combinados novos*. As built so far the chips are *Tudo*, *Itens de recibos*, *Pagamentos*, *Pedidos*
  (what the chat asked: a reimbursement, since slice 27c, what a payment was said to cover, since 27d, and an amount the two sides agreed, since 27e), *Quem é quem*, *Outras* and *Decididas*. *Pagamentos* holds the pairs: a document and a bank movement that are each other's
  only likeness, asked as *Este movimento pagou este recibo?* with the answers *É este o pagamento* and *Não é*, and
  no leaving for later, because a pair is worked out when the page is drawn and simply stays until answered.
- **Bulk banner** when exact matches exist (same as on Hoje), expandable to list them (person, amount, what it pays).
- **Two panes** (list 380 px, detail fills; on a phone the list, then the detail as a full screen with a back button).
  - **List.** One row per decision: an icon for its kind, the question in one line (two at most), a muted line with person,
    amount and date. The selected row has an `--accent` left marker and `--accent-soft` fill. Decided rows collapse out of
    the list and the next one is selected. A footer hint: "J e K para mudar, Enter para confirmar".
  - **Detail.** In this order:
    1. The **question** as a heading, in the owner's words.
    2. **Por que estou perguntando**: one or two plain sentences.
    3. **A proposta**: a "from → to" strip: on the left the evidence (the transfer, the document, the message) as small
       cards; an arrow; on the right what confirming records ("R$ 480,00 ligados a Brita, obra Reforma da cozinha" and "R$
       320,00 ligados a Areia"), with the arithmetic shown when amounts are combined ("R$ 480,00 + R$ 320,00 = R$ 800,00,
       fecha exatamente").
    4. **As evidências**: the document mock beside *O que foi lido*, the message bubble, the bank line (until a movement is linked: how many movements of the same amount are near the date, linking to them on the document's page), as in the drawer but
       inline.
    5. **Correcting**, for a receipt's item: a closed disclosure above the actions, *Corrigir antes de confirmar*,
       with the job, the amount, the day and the description, and its own button *Confirmar com as correções*. While
       it is open the actions do not stick and their primary button steps back: one primary in view.
    6. **Actions**, sticky at the bottom of the pane: the primary answer (worded for the question, e.g. "Sim, cobre os
       dois"), then secondary answers (e.g. "Dividir de outro jeito", "É de outra pessoa", "Não é do negócio"), and the
       quiet "Decidir depois". After a decision, a toast-like line at the top of the list: "Decidido: Sim, cobre os dois."
       with **Desfazer**.
- **Kinds of question** (each profile has several; wording changes with the profile's words):
  | Kind | Example question | Primary answer |
  |---|---|---|
  | unexplained money in | "De quem são estes R$ 120,00?" | pick one of the suggested people, or "É de outra pessoa" |
  | unexplained money out | "Para que foram estes R$ 129,90?" | "É um custo de…" / "Não é do negócio" |
  | payment to combine | "Esta transferência de R$ 800,00 cobre estes dois recibos?" | "Sim, cobre os dois" |
  | payer with another name | "O PIX de R. Almeida é a mensalidade do Pedro?" | "Sim, é do Pedro" (and remembers the alias) |
  | document read | "Registrar este recibo de R$ 480,00 como custo da obra?" | "Registrar", with a toggle "Repassar ao cliente" |
  | document with no kind | "Isto é um orçamento ou um recibo?" | "É um recibo" / "É um orçamento" |
  | new agreement in a chat | "A Marina fechou um bolo de R$ 250,00 para sábado?" | "Sim, criar a encomenda" |
  | fact with no payment | "A torta de R$ 90,00 foi paga em dinheiro?" | "Sim, em dinheiro" / "Ainda não pagou" |
  | request with no document | "Reembolsar R$ 60,00 de frete sem recibo?" | "Sim, registrar" / "Pedir o recibo antes" |
- **Deciding changes the data.** Confirming turns suggested links into confirmed ones, gives an unexplained movement its
  person, records a declared payment, creates the combinado. Every figure on every screen follows. Undo restores it,
  while nothing else rests on what was decided (section 11).

### 6.3 Pessoas (`#pessoas`) and one person

**List.** Title "Pessoas". A segmented filter: *Todas*, *Me devem*, *Eu devo*, *Em dia*; a role filter (cliente,
fornecedor, equipe). A ruled table:

| Pessoa | Combinados | Saldo | Última mensagem | A conferir |
|---|---|---|---|---|
| avatar, name, muted roles | count with shape tags | "me deve R$ 1.500,00" in `--receive` / "devo R$ 350,00" in `--pay` / "em dia" muted | time and a one-line snippet | count, amber, or empty |

Sorted by open amount, largest first. A row opens the person.

**One person.** Back link "Pessoas". Header: large avatar, name, roles, and the aliases as a muted line ("No WhatsApp:
Marina L. · Também paga como: João L. Souza"). Right of the header, the **saldo** as the page figure with its words ("me
deve" / "devo" / "em dia"), and actions: **Registrar pagamento em dinheiro** (opens a small dialog: amount, date, what it
pays; saving adds a *Declarado* movement), secondary **Novo combinado**. As built so far (slice 25a) *Novo combinado*
is a disclosure in a section *Combinados* of the person's page, between *Como aparece* and *Dinheiro*, for the simplest
shape only: who pays, how much, for which job; the rows are a ruled sheet with a tag, the amount, the job and what is
left, with no shape tag, bar or date yet. Since slice 25b a row also lists the payments put towards it and offers
those that may be of it, each with *É deste combinado*.

Since slice 30a the page uses a *Conversa* section before *Dinheiro*. Both share the chosen period. A document opens from the message that brought it, and a request links to its question or decision. The tabs below describe the longer-term design.

- **Linha do tempo** (default). The conversation and the money as one chronological stream, newest last, grouped by day:
  chat bubbles (theirs left, the owner's right), and between them, in the centre column, **fact cards**: a transfer (amount,
  truth badge, what it was linked to), a document (a small paper thumbnail, its kind and total, "lido"), a combinado created
  or a part becoming owed. Each fact card opens the drawer. This is the WhatsApp chat annotated with what it meant.
- **Combinados.** The person's agreements as cards: title, shape tag, a progress bar (received of agreed, with the two
  amounts), open amount, next date.
- **Dinheiro.** The person's movements as the *Dinheiro* table, filtered.
- **Extrato.** A statement of account with this person for a chosen period, titled with the profile's closing word
  ("Acerto de sexta", "Fechamento do dia", "Fechamento do mês"): what became owed, what was paid, the difference, line by
  line, each with its evidence link; a line "Fecha: sim" or "Falta R$ 60,00: frete sem recibo"; and **Confirmar o acerto**,
  which marks the period closed (state only).

*As built in slice 32b.* Choose *Ver extrato* on a recorded person's page to see their bank movements and totals in
the same period. The separate *Fechamento* section shows their undated agreements, grouped by job and direction,
each linked to the evidence behind it. *Confirmar o fechamento* saves a version of the current amounts for that
group. *Reabrir* requires a reason and starts the next version. The earlier figures stay available in *Versões
confirmadas*. A warning appears if the current amounts or allocations differ from those last confirmed.

The saved closing rhythm sets the initial bank period on *Extrato*. *Quinzena* covers the last fifteen days.
*Por trabalho* uses all imported movements. Choosing a period on the person's page or the statement takes
precedence over this default. The rhythm is shown alongside the closing word, and the bank filter leaves the
settlement lines unchanged.

### 6.4 Combinados (`#combinados`) and one combinado

*As built.* The navigation keeps *Combinados* (`/combinados`) beside the profile's word for jobs (`/obras`).
The two sides can be filtered by enabled shape. *Novo combinado* opens the form for a new agreement.
Each dated charge opens its own evidence and the schedule of its plan, with links to the other charges.
*Mensal* shows every planned month for that person. *Em etapas* and *Rateio* show the individual stages
or people's shares. *Conta* adds charges on their due dates, subtracts applied payment shares on the day
of the bank movement or declared cash payment, and shows any undated payments last. A date of settlement
requires a known day for every payment. These tables stack on a narrow screen.

The nav label and page title use the profile's word ("Obras", "Encomendas", "Mensalidades"); the generic word appears in
the subtitle: "Tudo o que foi combinado com clientes e fornecedores."

**List.** A direction toggle: *A receber* (with clients) / *A pagar* (with suppliers and the team). Shape filter chips
(only the shapes the profile uses). A ruled table: title with shape tag; person; progress (a slim bar and "R$ 5.000,00 de
R$ 15.000,00"); em aberto; próxima data; situação (em dia, vence em N dias, vencido há N dias, quitado, cancelado).
Primary button **Novo combinado**: a dialog with the **six shapes as cards** (label, one-line description from the table
in section 3, a tiny schematic drawn with CSS: one block; three blocks in a row; repeating blocks; a row of N dots; a
rising stack; several arrows into one block). Shapes the profile does not use are shown muted with "ativar em Perfil do
negócio". Choosing one shows a short form for that shape; saving adds it (state only).

**One combinado.** Header: title, shape tag, person (link), and three figures: **Combinado**, **Recebido** (or **Pago**),
**Em aberto**. Then the body for its shape:

- **Em etapas.** A ruled table of stages: etapa, valor, recebido, em aberto, situação, with a thin progress bar per row.
  Then two separate sheets side by side: **Custos repassados ao cliente** (each cost, its document, its amount, and whether
  the client has reimbursed it) and **Custos seus** (materials not charged back, payments to the team, each with its truth
  badge). Then **Quanto ficou comigo**: recebido pelo trabalho − custos seus, with the sentence "Os repasses não entram
  nesta conta." This is the only place a result is computed.
- **Único.** A horizontal track of its moments: *Combinado* → *Sinal* → *Entregue* → *Pago*, each reached or not, with
  date and amount; a cancelled one shows *Cancelado* and the refund of the sinal linked to the original payment.
- **Mensal.** The **grid**: people down, months across (three months), each cell *pago* (date), *parcial* (the open part),
  *em atraso*, *a vencer*; cells open the drawer. A row total "em aberto". When opened for one person, the same as a single
  row with larger cells. This is the "who hasn't paid this month" view.
- **Conta.** A running ledger: date, what (a purchase adds, a payment subtracts), amount, **saldo** after each line.
- **Pacote** and **Rateio** need no detail screen in this prototype; they exist in the shape picker.

### 6.5 Dinheiro (`#dinheiro`)

Tabs: **Movimentos**, **A receber**, **A pagar**. The period control applies to all three: *Movimentos* lists what
moved in the period, and *A receber* and *A pagar* show what was open at its end, so *Total* is what is open today.

- **Movimentos.** Filter chips: *Tudo*, *Sem explicação*, *Sugeridos*, *Entradas*, *Saídas*. A ruled table: data; pessoa
  (avatar and name, or "Desconhecido" with the name on the statement in muted text); descrição; **entrou**; **saiu**;
  ligado a (chips naming the parts or costs, several when split, "sem explicação" in `--ask` when none); truth badge. A
  foot row with the totals in and out. A row opens the drawer. Until a movement is linked to what it pays, a movement
  of the same amount as a receipt or a proof, near its date (the amount and the day registered from it, once its item
  is confirmed or corrected, else those read), says so in a quiet line under its description, *Parece
  com*, linking to the document: a likeness, never called a payment. The owner makes the link on the document's page
  (*É este o pagamento*), and from then on the movement says *Pago:* with the document, as a fact, here and wherever
  the table is shown.
- **A receber.** Grouped by person, with aging columns: *Chegou, a conferir*, *Vencido*, *Próximos 7 dias*, *Depois*, *Total*. Each person row
  expands to its open parts. A foot row with totals.
- **A pagar.** The same, mirrored, in `--pay`.

*As built for movement filters.* *Entre suas contas* and *No cartão* are also available. Among counted movements
without a current payment link, *Sugeridos* shows a unique pair or an open, applicable proposal to link or replace
bank evidence. *Conferir* opens the corresponding question. *Sem explicação* shows the rest, including movements
that resemble several documents. Provisional purchases on a card stay out of both filters until posted.

*As built in slice 32c.* The balance views use the **current** confirmed open amounts. The period end is a reference
for classifying maturities. A due date alone cannot establish when a charge first existed or when all changes to
its allocations took effect. *Sem data* groups balances without a known due date. Expanding a person shows the
individual charges, each linked to its agreement, and any pending share links to *A conferir*.

### 6.6 Agenda (`#agenda`), only with the Agenda module

**As built.** Turn on *Agenda* in the profile, then run `npm run serve -- --agenda arquivo.ics`
with the path to a local export. Each visit reads the file again. The page shows the start of each event.
Use an existing job name as the event title or supply it as `X-WORK-LEDGER-JOB`. Only the ledger provides
prices and payment status. The header shows the balance of today's jobs, each counted once.
`STATUS:CANCELLED` marks a cancellation. Optional `X-WORK-LEDGER-STATE:REALIZADO` and
`X-WORK-LEDGER-STATE:FALTOU` mark attendance. Other events stay scheduled. The page counts omissions,
including recurring events, duplicate identifiers and unsupported time zones. The direct calendar connection
and conversation source below are still planned.

A week as a list by day (not a calendar grid): for each entry the time, person, what, amount, and two states side by side:
**aconteceu?** (*Realizado*, *Cancelado*, *Faltou*, *Marcado*) and **pago?** (*Pago*, *Sinal pago*, *Em aberto*). A source
mark on each: "Google Agenda" or "lido da conversa". Today is marked. A quiet header line: "3 entregas hoje · R$ 340,00 a
receber na entrega". Previous and next week buttons (two weeks of data are enough).

### 6.7 Fontes (`#fontes`)

One sheet per source, each with a state, its coverage, what it reads and the read-only promise:

- **WhatsApp**: the conversations chosen for the business, each with a switch (state only) and its last message time;
  "Somente leitura: nada é enviado nem marcado como lido."
- **Banco**: the accounts chosen; "Extrato até 08/01/2026"; a warning when behind.
- **Agenda** (when the module is on): "Google Agenda: Encomendas"; or a **Conectar** button when it is off.
- **Leitura de documentos**: the reading service, "conectado"; "Os documentos são enviados como estão."

Then **Importações**: a ruled table of the latest runs: quando, período, mensagens novas, anexos baixados, documentos lidos,
propostas feitas, resultado. A primary **Importar agora** (shows a short progress state, then a new row; state only).

### 6.8 Perfil do negócio (`#perfil`)

This screen is where "generic" becomes visible. It is also the prototype's profile switcher.

*As built so far (slice 28a, 12 December 2026).* The page is `/perfil`, in the navigation's foot group. It shows how
the business appears (the own record's name, edited on its own page) and lets the owner choose **what the business
calls a piece of work**: seven presets (*Obras e reformas*, *Encomendas*, *Atendimentos*, *Serviços*, *Projetos*,
*Turmas e aulas*, *Pedidos de clientes*) or a word of its own, singular, plural and gender. Every screen that names a
piece of work uses it, with the agreement Portuguese asks of its gender; addresses do not change. The change takes
effect on saving, the pages having no script. A second form saves the client and closing labels,
active shapes, modules and closing rhythm. Demo datasets remain separate from real records.

- **Tipo de negócio**: cards for presets: "Obras e reformas", "Encomendas", "Mensalidades", "Atendimentos com hora
  marcada", "Vendas na conta", "Personalizado". The three presets with data (section 9) switch the whole prototype; the
  others are shown as cards marked "sem dados neste protótipo".
- **Como você chama**: three fields, prefilled per preset: a piece of work ("obra" / "encomenda" / "mensalidade"), the
  client ("cliente" / "cliente" / "responsável"), the closing ("Acerto de sexta" / "Fechamento do dia" / "Fechamento do
  mês"). Editing "obra" to another word renames the nav item and titles at once.
- **Formas de combinado em uso**: the six shapes as rows with a switch and the one-line description.
- **Módulos**: Agenda; Custos repassados ao cliente; Pagamentos à equipe. Turning Agenda off removes the nav item.
- **Ritmo de fechamento**: dia, semana, quinzena, mês, por trabalho.

### 6.9 Buscar ou perguntar (the field in the rail, and `#pergunta`)

**As built in slices 30b and 30c.** Type a name or amount and press Enter or the magnifier to find records
at `/buscar`. Press *?* for questions at `/pergunta`, or end a question with a question mark and press Enter.
With the field empty, *?* offers examples. The same field sits above navigation on a narrow screen.
These forms work with scripts off. Native menus and *Atualizar* change the filters in a single submission.
The local reader understands common phrases. Serving with `--question-model <slug>` enables a separate
*Ler com ChatGPT* button to send only the typed question. Imported chats are numbered because names are
unavailable. Questions on what fell due in a period explain when dates are missing. The live panel, automatic
updates, due dates and evidence drawers below describe the intended interaction.

A question bar, **not a chat**. The screens stay the product; asking is a faster way into them. Four rules:

1. **The answer is computed, never written.** Reading the question only turns it into filters. The figure and the rows
   come from the same functions as the screens, so an answer always agrees with *Dinheiro* and *Pessoas* and carries the
   same kinds of truth (principle 3). No free prose with numbers anywhere in an answer.
2. **The reading is shown and can be corrected.** Every answer starts with the filters it was read as, as chips.
   Changing a chip changes the answer. A follow-up is a chip edit, not a second message.
3. **It changes nothing.** An answer has no action that decides, edits or sends. Decisions stay in *A conferir*.
4. **It never guesses.** A question it cannot read gets "Não consegui ler essa pergunta" and examples, never a
   near answer.

**The field.** Placeholder "Buscar ou perguntar…", a `/` key hint at its right edge; pressing `/` anywhere outside a
field focuses it. Below 900 px it is a magnifier button in the top bar that opens the field and its panel as a
full-screen sheet, and the field is nowhere else on a phone, not in the menu. A combobox with a listbox panel under
it:

- **Focused and empty:** a group *Experimente perguntar* with four example questions in the business's own words
  (below). Choosing one asks it.
- **While typing:** results at once, grouped *Pessoas*, *Dinheiro*, *Documentos* (as before), and, whenever the text has
  two words or more, a last row **Perguntar “<text>”** with an Enter hint. The first result is highlighted; the
  *Perguntar* row is instead when nothing is found or the text ends in a question mark, so a question typed as one
  is always asked. Up and Down move, Enter chooses, Esc closes and keeps the text.
- With one word and nothing found: "Nada encontrado para “xyz”".

**The answer page (`#pergunta`).** In the content column, like any screen; the rail keeps the question in the field.

- **Title:** the question as typed, in quotation marks, 18 px.
- **Entendi assim:** a row of chips, each "dimension: value". Dimensions: **O quê** (*Recebido*, *Pago*, *A receber*,
  *A pagar*, *Movimentos*, *Conversa*), **Quem** (a person), **Trabalho** (a combinado, labelled with the profile's
  word), **Quando** (the period control's options), **Sobre** (words to look for, only with *Conversa*). A chip opens
  a small menu of the other values of its dimension; every chip but *O quê* has a remove button. A dimension the
  question did not name is a quiet dashed button, "+ Quem", "+ Quando", that opens the same menu. The answer below
  recomputes at once. With no *Quando* the answer covers everything. While the question is being read (the prototype waits 500 ms) this row says "Lendo a pergunta…"
  and the rest is a quiet skeleton.
- **The answer:** a label that restates the filters in words ("Recebido de Marina L., 05/01 a 09/01/2026") and the
  figure at 28 px. When waiting money exists, the second line in the ask style, exactly as on the screens ("R$ 800,00
  já chegaram e esperam conferência"). Then the rows that make the figure up, in the component the screens use: the
  *Movimentos* table for *Recebido*, *Pago* and *Movimentos*; the aging table, grouped by person, for *A receber* and
  *A pagar*. A foot row with the total. Every row and amount opens the evidence drawer. Three points of meaning:
  - *Movimentos* shows two figures, *Entrou* and *Saiu*, never one sum.
  - *Recebido* and *Pago* are the money that moved. With a *Trabalho* chip they are what that combinado received or
    paid, where pass-through costs do not count, and the label says so: "Recebido pela obra Reforma da cozinha, sem
    repasses".
  - For *A receber* and *A pagar*, *Quando* is when the amount falls due: "Quem não pagou janeiro?" lists what fell
    due in January and is still open, under the label "A receber com vencimento em janeiro de 2026". When more is
    open from before the period, one muted line under the table says so, "Mais R$ 380,00 em aberto de antes deste
    período", as a link that removes the *Quando* chip.
- **Conversa:** no figure. A count ("2 mensagens sobre “frete”") with one *Declarado* badge beside it, then the
  messages as a chat, quoted whole and never summarised: grouped by conversation, each group under one quiet line
  with the conversation's name and "abrir conversa" (the person's timeline), and inside it by day, each bubble with
  its sender and time. The badge and the link are said once, not on every bubble. Nothing found: "Nenhuma mensagem sobre “x” nas conversas importadas."
- **Go on from here:** quiet links, "Abrir <pessoa>" when *Quem* is set, "Abrir em Dinheiro" otherwise (keeping the
  period). From an *A receber* or *A pagar* answer with a *Quando* chip the link reads "Ver tudo a receber em
  Dinheiro" (or "a pagar") and opens that tab on *Total*, since the tab counts what is open, not what fell due.
- **Which one?** When the name in the question fits more than one person, the *Quem* chip is in the ask style, "Qual
  Marina?", its menu lists the candidates, and no answer is shown until one is chosen.
- **Not read:** "Não consegui ler essa pergunta." Then "Posso responder quanto entrou ou saiu, quem deve, o que você
  deve e o que foi dito numa conversa." and the four examples.
- **Foot note, muted:** "Calculado dos seus registros. Só o texto da pergunta é enviado para leitura." In the
  prototype, add: "Neste protótipo a leitura da pergunta é simulada."

**Example questions.** Prumo Reformas: "Quanto a Marina pagou esta semana?", "Quem me deve?", "Quanto paguei ao
Depósito Central em janeiro?", "O que foi dito sobre o frete?". Doces da Lia: "Quanto entrou hoje?", "Quem ainda não
pagou?", "Quanto devo para a Distribuidora Doce Lar?", "O que a Letícia combinou?". Van do Beto: "Quem não pagou
janeiro?", "Quanto entrou este mês?", "Quanto devo no Posto Rota?", "O que foi dito sobre o dia 20?".

**In the product** the reading is done by the document reading service, which receives the question's text and nothing
else, and returns the filters in a closed form; names are matched to people on the owner's machine. When the service is
not connected, finding works as always and the *Perguntar* row reads "Perguntar precisa da leitura de documentos
conectada" with a link to *Fontes*. **In the prototype** a small pattern reader stands in: words for what (recebi,
entrou, pagou; paguei, gastei, saiu; me deve, não pagou; devo; disse, combinou, foi dito), a person or combinado named
in the text, and a period (hoje, esta semana, este mês, a month's name, no total).

## 7. States to design, not skip

- Empty: no decisions; a person with no money yet; a list with nobody in it ("Ninguém com essa situação."); a search with no result ("Nada encontrado para “xyz”").
- A question: being read; not read; a name that fits two people; an answer with no rows ("Nada neste período." under a
  figure of R$ 0,00); a conversation question with no message found.
- A source behind: the figures of Hoje carry a muted note "Banco disponível até 08/01".
- Suggested amounts: wherever a figure includes suggested links, a small `--ask` mark and "inclui R$ 800,00 sugeridos".
- Long names and long messages wrap; nothing is clipped. Amounts never wrap.
- Phone width (390 px): rail becomes a top bar; tables scroll sideways inside their own box; two panes become two steps.

## 8. Words

Plain Brazilian Portuguese, as the owner speaks: "me deve", "devo", "em dia", "sinal", "na conta", "repasse". Sentence
case. A button says what happens ("Confirmar os 5", "Sim, cobre os dois"). No exclamation marks, no jargon ("alocação",
"obrigação", "conciliação" never appear; say "ligado a", "em aberto", "conferir").

## 9. The three businesses in the prototype

All data is invented. Use ordinary first names with an initial for people and plainly generic names for companies; put
"Dados de demonstração" in the rail under the business name. Every figure on screen is **computed** from one data object
per business, so numbers always agree across screens and follow the period and the decisions. "Today" is **Friday, 9
January 2026, 18:10** for all three.

### A. Prumo Reformas: preset "Obras e reformas"

Words: obra / cliente / Acerto de sexta. Shapes: Em etapas, Único, Conta. Modules: custos repassados, pagamentos à
equipe. No Agenda. Sources: a WhatsApp group per obra, one bank account (statement up to yesterday).

- **Reforma da cozinha**, client Marina L., em etapas: Demolição R$ 4.000,00 (paid in December), Alvenaria R$ 5.000,00
  (paid 09/01, confirmed), Acabamento R$ 6.000,00 (not yet due).
- This week in the group: a receipt for gravel R$ 480,00 (07/01) and one for sand R$ 320,00 (08/01), both bought by the
  business at Depósito Central and to be passed on; a message "frete da areia deu 60, paguei na hora" (08/01), no receipt.
  On 09/01 Marina transfers R$ 800,00 and posts the proof: the suggestion is that it covers the two receipts.
- A quote from Casa das Tintas for R$ 710,00 arrived as a photo whose kind was not read.
- Own costs: R$ 1.200,00 paid in cash to Jonas (eletricista, equipe), declared.
- **Banheiro do apê 12**, client Rafael T., em etapas: Etapa 1 R$ 3.000,00, of which R$ 1.500,00 received on 02/01; the rest
  was due 06/01 (overdue).
- Supplier **Depósito Central**, a conta: purchases of the week R$ 800,00 paid by PIX on the days of the receipts; a
  further purchase of cement R$ 350,00 on 09/01 on the tab, due 16/01.
- An outgoing PIX of R$ 129,90 on 06/01 to "Auto Posto Avenida" with no explanation.
- Queue (6): the R$ 800,00 covering two receipts; each receipt as a cost to pass on (2, exact, part of the bulk banner
  together with the supplier payments that match them); the frete with no receipt; the quote with no kind; the R$ 129,90.

### B. Doces da Lia: preset "Encomendas"

Words: encomenda / cliente / Fechamento do dia. Shapes: Único, Conta. Modules: Agenda. Sources: direct chats with clients,
one bank account (up to today), Google Agenda "Encomendas".

- Bolo de aniversário 2 kg, Camila R., R$ 250,00: sinal R$ 100,00 on 07/01, delivered today 09/01, balance R$ 150,00
  received today.
- Docinhos (50), Bruno M., R$ 60,00, delivered and paid 08/01.
- Torta de limão, Dona Vera, R$ 90,00, delivered today, no payment in the bank: "foi em dinheiro?"
- Bolo de casamento, Patrícia S., R$ 400,00, sinal R$ 100,00 on 05/01, cancelled 08/01, sinal returned 08/01 (the refund
  is linked to the original payment).
- A PIX of R$ 120,00 today from "J C Oliveira" matching no encomenda.
- A chat today in which Letícia A. closes "um bolo de R$ 280,00 para sábado dia 17, mando o sinal de 100 amanhã": a new
  combinado to confirm.
- Next week in the Agenda: four encomendas with dates, two with sinal paid.
- Supplier **Distribuidora Doce Lar**, a conta: ingredients R$ 85,00 paid by PIX 08/01 with its nota (document read, to
  register as an own cost); packaging R$ 140,00, boleto due 15/01.
- Queue (5): cash for the torta; whose R$ 120,00; the new encomenda; the nota as a cost; one exact match in the banner.

### C. Van do Beto: preset "Mensalidades"

Words: mensalidade / responsável / Fechamento do mês. Shapes: Mensal, Conta. No Agenda, no pass-through. Sources: direct
chats with the parents, one bank account (up to today).

- Eight children, R$ 380,00 a month each, due on the 5th. The grid shows November, December and January.
- January: five paid in full and on time (exact matches: some confirmed, three still suggested, in the bulk banner); one
  paid by a transfer from "R. Almeida", a name not seen before, for Pedro's mensalidade (to confirm, and remember the
  alias); one paid R$ 200,00 of R$ 380,00; one unpaid, who also has December unpaid (R$ 760,00 overdue).
- A parent's message: "posso pagar dia 20 este mês?" in the timeline of the one who paid in part.
- Costs: fuel at **Posto Rota**, a conta, R$ 620,00 open, to be paid at the end of the month; maintenance R$ 450,00 paid
  by PIX on 03/01 with a nota (document read).
- Queue (5): R. Almeida; the maintenance nota as a cost; three exact matches in the banner.

## 10. What the prototype must prove

1. One structure serves three unlike businesses: switch the preset in *Perfil do negócio* (and from the business name in
   the rail) and every screen keeps its place while the words, shapes and data change.
2. The queue is the product: deciding moves the numbers everywhere, and undo moves them back.
3. Every amount opens its evidence.
4. The period is whatever the owner wants.
5. Asking is a way into the screens, not a second product: each example question gives the figure the matching screen
   gives, follows the decisions made in the queue, and shows how it was read.

## 11. From the prototype to the product

The prototype is one page that keeps everything in memory. The product is the local application of
[design.md](design.md): pages the server renders from the kept database, on the loopback address only.

- **Pages with addresses.** Each screen is a page: `/` is *Hoje*, then `/conferir`, `/pessoas` and one person under it,
  `/combinados` and one under it, `/dinheiro`, `/agenda`, `/fontes`, `/perfil`, `/pergunta`. What the prototype kept in
  memory (the person opened, the tab, the period, the filters, the question) is in the address, so any view can be
  reloaded, kept as a bookmark and opened in a second window. What names a person, a question or a job in an address is a
  code, never their name, a number or an id: an address ends up in the browser's history.
- **Complete without a script.** Every page is whole and every decision can be made with scripts off: navigation is
  links, a decision is a form. One small script of the application's own, served by it, may make what is already there
  quicker: the evidence as a drawer over the page instead of a page of its own, the keys of the queue, results while
  typing in the field, a decided item leaving the list without a reload. No framework, no build step for it and no
  script from anywhere else; the content security policy allows only the application's own.
- **Nothing from outside.** Stylesheet, fonts, script and images come from the application. No page asks another
  machine for anything.
- **Only what the engine can tell.** A screen enters the navigation when it is built, and a figure the engine cannot yet
  compute is absent, never a zero. Until the business is kept in the database (slice 7 below) the words are the generic
  ones: *Combinados*, *cliente*, *Fechamento*.
- **A decision is a write.** It is a POST from the application's own page, checked as coming from it, carrying the
  version of what is decided; a stale one is refused and the page says the item changed meanwhile ([design.md](design.md),
  rule 6). Whatever else the owner writes from a page goes through the same door: registering a person, and saying which bank
  movement paid a document, are each a proposal the owner makes and confirms at once, checked the same way, kept with
  its decision and undone like any other.
- **Undo.** In the engine a decision is never erased. *Desfazer* in the product is therefore a new decision that
  reverses the last one and is kept in the history: the proposal waits again and what confirming recorded is taken out.
  It is offered only while nothing else rests on what it reverses, and only for what has a reverse: an item from a
  receipt, a person, a person's name, an identifier, a payment and its first link to the bank. Otherwise the page says why not. What was decided is found again under
  *Decididas* in *A conferir*.
- **Real content is text.** Names, messages and what was read from documents are shown as text, escaped, as the
  documents screen already does.

## 12. Build order

Each line is one or more slices of [design.md](design.md), section 8, built and reviewed in turn on the kept data.

| # | Delivers | Needs from the engine |
|---|---|---|
| 1 | The shell and the visual system; then *Dinheiro* with *Movimentos*, and *Hoje*, read-only | The period's movements from the bank kept; the proposals waiting, counted; how far each source reaches |
| 2 | *A conferir*, read-only and then with the first decisions: an item from a receipt, who is who, a document's kind. Moved before *Pessoas* on 10 December 2026: the kept data holds no recorded person, and people come to exist by deciding these | The first write over the web; undo as a reversing decision |
| 3 | *Pessoas* and one person, first read-only with what the engine can tell (the list, how each appears, their money at the bank and their documents), then registering an entry as a person from its page, then the timeline of the conversation; finding by name and amount in the field | `everyone`; the timeline of a person from what is kept |
| 4 | Payments explained: a proof and a bank movement as one payment, and what it pays | A payment from a bank movement; matching, proposed |
| 5 | Agreements read from the chat: *Combinados*, shapes *Único* and *Em etapas* | Reading messages; the agreement and its parts |
| 6 | More shapes: *Mensal* first, then *Conta*; *Pacote* and *Rateio* after | Parts that become owed by the calendar or by use |
| 7 | *Perfil do negócio* | The business kept in the database: its words, shapes, modules, and its own identifiers |
| 8 | *Agenda* | A calendar source, read only |
| 9 | Asking, in the field (section 6.9); the owner saw it in the prototype and approved it as designed, "for now", on 11 December 2026 | Reading a question into filters through the reading service |

## 13. The engine behind the words

| In the interface | What the application can show | Limits |
|---|---|---|
| *Pessoa* | Names, identifiers, balances, bank appearances, conversation, statement and the owner's own record | A person may participate in several jobs. There is no separate directory of job roles. |
| *Combinado* | Agreements read from chat, manual charges in six shapes, due dates, running tabs, package use and split costs | Recurring charges have a fixed term. An undated agreement stays undated. |
| *Movimento* | Bank movements, pending card purchases, cash declarations and evidence from documents | Pending card purchases stay outside the totals until posted. |
| *Ligação* | Review proposed links, confirm an exact group or settle individual charges and undo a decision | An ambiguous match needs individual review. |
| *Custo* | Receipts, reimbursements, work and team payments, and the result across stages | A result depends on classifying the payments for the job. |
| *Evidência* | Messages, documents with excerpts, bank movements and a read-only local calendar export | The calendar gives context. It never creates a payment or a charge. |
| *Pendência* | Decisions, suggested payments, upcoming and overdue charges, unexplained bank movements and stale sources | Use *Dinheiro* for movements with no proposed link. |

## 14. Open decisions

| Question | Where it stands |
|---|---|
| Is the question bar (section 6.9) wanted? | Settled by the owner on 11 December 2026: seen in the prototype and approved as designed, "for now". |
| How is cash recorded? | On the recorded person's page, open *Registrar em dinheiro*. Choose *Recebi desta pessoa* or *Paguei a esta pessoa*, enter amount, job and date, and optionally link an open agreement. The amount is marked *Informado por você* on the person and counted as declared on the job. The form links to the decision with undo. |
| How do credit-card purchases enter? | Decided by the owner on 10 December 2026: a card is one of the owner's accounts. A purchase on it counts as paid on the day it was made; paying the card's bill is a movement between the owner's accounts and is not counted again; and movements between the owner's accounts, the redemption of an investment among them, are shown apart, never inside *Entrou* or *Saiu*. Since slice 12c a movement keeps the kind of its account, its rail and what the source takes it for, which is what tells these apart. Under *Tudo* and *No cartão*, *Compras pendentes no cartão* shows the purchases the source still marks as pending with their date, description, amount and *Pendente*. They stay outside the figures and receipt matches until posted. |
| How does the business say "this is me"? | Settled on 11 December 2026, with the owner's agreement. Among the parties of a payment or an agreement the business is its own side, a fixed marker and not a name, shown as *você*. What says who the business is, is a record of the people under that same reserved id (slice 26a): its name is what the business is called, its identifiers are how it appears at the bank and in documents. The owner makes it by answering **Sou eu** to a who-is-who question or on an entry's page; it is left out of *Pessoas*, shown above the list as *Você*, and questions about it are asked in the second person. The profile links to the same record for editing. |
| Is the application to be opened from a phone? | Settled by the owner on 11 December 2026: wanted, but not in the first version. The product answers on the loopback address only, so today no phone reaches it; reaching it from one means answering beyond the machine, with a sign-in. Until then a page must not break in a narrow window, and the phone layouts of this design get no review of their own. |
| Which second real business tries the design? | Open. The kept data is one renovation seen from the client's side. |
