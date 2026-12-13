import type { Shape } from "./profile.ts";
/** The terms that travel with one charge, including when it is undone and proposed again. */
export type Plan = {
  readonly shape: Shape;
  readonly due: string;
  readonly group: string;
  readonly part: number;
  readonly count: number;
};
