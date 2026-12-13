import { ownSide } from "../core/ledger.ts";
import { capitalised, defaults, type Shape, shapeKeys, shapes } from "../core/profile.ts";
import type { Records } from "../store/rows.ts";
import { addressCode } from "./address-code.ts";
import { type FormKeys, hiddenField, requestFields } from "./form-fields.ts";
import { escapeHtml } from "./markup.ts";
import type { Page } from "./shell.ts";

const descriptions: Record<Shape, string> = {
  single: "Um valor e um vencimento.",
  staged: "Dividir o total em etapas mensais. Os primeiros pagamentos recebem os centavos restantes.",
  recurring: "Repetir o mesmo valor em cada mês do período contratado.",
  tab: "Adicionar uma compra à conta da pessoa neste trabalho.",
  pack: "Cobrar um preço pelo conjunto de unidades.",
  pool: "Dividir o total em partes iguais entre as pessoas selecionadas.",
};
const counts: Partial<Record<Shape, string>> = { staged: "Etapas", recurring: "Meses", pack: "Unidades" };

export function newPlan(records: Records, keys: FormKeys, today: string): Page {
  const selected = records.profile.settings ?? defaults;
  const people = records.people.filter((p) => p.id !== ownSide);
  const cards = shapeKeys.map((shape) => {
    const head = `<strong>${shapes[shape]}</strong><span>${descriptions[shape]}</span>`;
    if (!selected.shapes.includes(shape))
      return `<div class="sheet inactive-plan">${head}<a href="/perfil">Ativar em Perfil do negócio</a></div>`;
    const count = counts[shape];
    const who =
      shape === "pool"
        ? '<fieldset class="choices"><legend>Escolha pelo menos duas pessoas</legend>' +
          people
            .map(
              (p) =>
                `<label class="choice"><input type="checkbox" name="pessoa" value="${addressCode(p.id)}">${escapeHtml(p.name)}</label>`,
            )
            .join("") +
          "</fieldset>"
        : '<label>Pessoa<select class="input" name="pessoa" required><option value="">Escolha</option>' +
          people.map((p) => `<option value="${addressCode(p.id)}">${escapeHtml(p.name)}</option>`).join("") +
          "</select></label>";
    return (
      `<details class="sheet"><summary>${head}</summary><form class="import-form" method="post" action="/combinados">` +
      requestFields(keys) +
      hiddenField("forma", shape) +
      who +
      '<label>Direção<select class="input" name="lado"><option value="receber">A receber</option><option value="pagar">A pagar</option></select></label>' +
      `<label>${capitalised(records.profile.work.singular)}<input class="input" name="obra" required></label>` +
      `<label>${shape === "recurring" ? "Valor mensal" : "Valor total"} (R$)<input class="input" name="valor" inputmode="decimal" required></label>` +
      `<label>Vencimento${shape === "staged" || shape === "recurring" ? " inicial" : ""}<input class="input" type="date" name="data" value="${today}" required></label>` +
      (count === undefined
        ? ""
        : `<label>${count}<input class="input" type="number" name="quantidade" min="2" max="60" required></label>`) +
      '<button class="btn primary">Salvar combinado</button></form></details>'
    );
  });
  return {
    title: "Novo combinado",
    screen: "agreements",
    content:
      '<a class="back" href="/combinados">Combinados</a><h1>Novo combinado</h1><p class="lead">Escolha uma forma. Para incluir uma pessoa, vá a <a href="/pessoas">Pessoas</a>.</p><div class="plan-options">' +
      cards.join("") +
      "</div>",
  };
}
