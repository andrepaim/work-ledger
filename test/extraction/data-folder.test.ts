import { describe, expect, it } from "vitest";
import { dataFolder, dryRunFolder } from "../../src/extraction/data-folder.ts";

const notAbsolute = (variable: string) => ({ ok: false, refusal: { problem: "data-folder-not-absolute", variable } });

describe("accept-model-credential-kept: the data folder comes from the environment, and nothing is guessed", () => {
  it("is WORK_LEDGER_DATA when it is set, whatever else is", () => {
    expect(
      dataFolder({ WORK_LEDGER_DATA: "/invented/data", XDG_DATA_HOME: "/invented/xdg", HOME: "/invented/home" }),
    ).toEqual({ ok: true, value: "/invented/data" });
  });

  it("is work-ledger in XDG_DATA_HOME when that is set and WORK_LEDGER_DATA is not", () => {
    expect(dataFolder({ XDG_DATA_HOME: "/invented/xdg", HOME: "/invented/home" })).toEqual({
      ok: true,
      value: "/invented/xdg/work-ledger",
    });
  });

  it("is .local/share/work-ledger in the home folder otherwise", () => {
    expect(dataFolder({ HOME: "/invented/home" })).toEqual({
      ok: true,
      value: "/invented/home/.local/share/work-ledger",
    });
  });

  it.each([
    ["a relative WORK_LEDGER_DATA", { WORK_LEDGER_DATA: "data", HOME: "/invented/home" }, "WORK_LEDGER_DATA"],
    ["an empty WORK_LEDGER_DATA", { WORK_LEDGER_DATA: "", HOME: "/invented/home" }, "WORK_LEDGER_DATA"],
    ["a relative XDG_DATA_HOME", { XDG_DATA_HOME: "./xdg", HOME: "/invented/home" }, "XDG_DATA_HOME"],
    ["an empty XDG_DATA_HOME", { XDG_DATA_HOME: "", HOME: "/invented/home" }, "XDG_DATA_HOME"],
    ["a relative HOME", { HOME: "home" }, "HOME"],
    ["an empty HOME", { HOME: "" }, "HOME"],
    ["no HOME at all", {}, "HOME"],
  ])("refuses %s rather than guess", (_what, environment, variable) => {
    expect(dataFolder(environment)).toEqual(notAbsolute(variable));
  });
});

describe("accept-model-credential-kept: a dry run keeps its invented sign-in only in a folder of its own", () => {
  it("uses the folder WORK_LEDGER_DATA names", () => {
    expect(dryRunFolder({ WORK_LEDGER_DATA: "/invented/dry-run", HOME: "/invented/home" })).toEqual({
      ok: true,
      value: "/invented/dry-run",
    });
    expect(dryRunFolder({ WORK_LEDGER_DATA: "/invented/dry-run/" })).toEqual({ ok: true, value: "/invented/dry-run" });
  });

  it("refuses to run without WORK_LEDGER_DATA, or with it naming the real data folder", () => {
    const ownFolder = { ok: false, refusal: { problem: "dry-run-needs-its-own-folder" } };

    expect(dryRunFolder({ HOME: "/invented/home" })).toEqual(ownFolder);
    expect(dryRunFolder({})).toEqual(ownFolder);
    expect(
      dryRunFolder({ WORK_LEDGER_DATA: "/invented/home/.local/share/work-ledger/", HOME: "/invented/home" }),
    ).toEqual(ownFolder);
    expect(dryRunFolder({ WORK_LEDGER_DATA: "/invented/xdg/work-ledger", XDG_DATA_HOME: "/invented/xdg" })).toEqual(
      ownFolder,
    );
  });

  it("refuses a WORK_LEDGER_DATA that is not absolute", () => {
    expect(dryRunFolder({ WORK_LEDGER_DATA: "dry-run", HOME: "/invented/home" })).toEqual(
      notAbsolute("WORK_LEDGER_DATA"),
    );
  });
});
