import { describe, expect, it } from "vitest";
import { periodHead } from "../../src/web/period-control.ts";
import { periodQueryOf } from "../../src/web/period-query.ts";

// The period control on its own, for what no page asks of it yet: keeping more than one thing beside the period.

describe("accept-money-period-in-address: the form of Outro keeps what its page keeps beside the period", () => {
  it("keeps each pair given, in order, as hidden inputs side by side, between the days and the button", () => {
    const head = periodHead("Página", undefined, periodQueryOf("?periodo=outro", "2026-01-10"), {
      path: "/pagina",
      kept: [
        ["filtro", "saidas"],
        ["ordem", "<b>"],
      ],
    });

    expect(head).toContain(
      '<form class="dates" method="get" action="/pagina"><label>De <input class="input" type="date" name="de">' +
        '</label><label>Até <input class="input" type="date" name="ate"></label>' +
        '<input type="hidden" name="filtro" value="saidas"><input type="hidden" name="ordem" value="&lt;b&gt;">' +
        '<button class="btn" type="submit">Ver</button></form>',
    );
  });
});
