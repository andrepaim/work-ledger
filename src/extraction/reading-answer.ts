import { fieldOf, isText, parsed } from "../core/fields.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import type { Draft } from "../core/reading.ts";

// The shape of the model's answer about one document: the JSON schema sent with the request, and the check of what
// comes back against that same schema. The shape is the core's `Draft` written as JSON, each field an object whose
// `state` says whether it was read, so the answer that passes the check is the draft the core then checks for content.

/**
 * The part of JSON Schema the answer is written in, as OpenAI's strict mode takes it: an object requires all its
 * properties and allows no other, and the three states of a field are alternatives of `anyOf`.
 */
export type Schema =
  | { readonly type: "string"; readonly enum?: readonly string[] }
  | { readonly type: "integer" }
  | { readonly type: "array"; readonly items: Schema }
  | ObjectSchema
  | { readonly anyOf: readonly Schema[] };

type ObjectSchema = {
  readonly type: "object";
  readonly properties: Readonly<Record<string, Schema>>;
  readonly required: readonly string[];
  readonly additionalProperties: false;
};

/** Why an answer is not a draft: it is not JSON, or the field at that path is not of the schema's shape. */
export type AnswerProblem =
  | { readonly problem: "answer-not-json" }
  | { readonly problem: "answer-of-another-shape"; readonly field: string };

/**
 * The schema of the answer: the kind, the total, the date, the receiver and the payer with their names and tax
 * numbers, each read with its value and excerpt or else absent or unreadable, and the items.
 */
export function answerSchema(): Schema {
  const text: Schema = { type: "string" };
  const integer: Schema = { type: "integer" };
  const field = (value: Schema): Schema => ({
    anyOf: [
      object({ state: { type: "string", enum: ["read"] }, value, excerpt: text }),
      object({ state: { type: "string", enum: ["absent", "unreadable"] } }),
    ],
  });
  const party = object({ name: field(text), taxNumber: field(text) });
  return object({
    kind: field({ type: "string", enum: ["receipt", "quote", "payment-proof", "other"] }),
    total: field(integer),
    date: field(text),
    receiver: party,
    payer: party,
    items: { type: "array", items: object({ description: text, amount: integer, excerpt: text }) },
  });
}

/** The draft an answer holds, when it is JSON of the schema's shape; its content is for the core to check. */
export function draftFrom(text: string): Outcome<Draft, AnswerProblem> {
  const answer = parsed(text);
  if (!answer.ok) {
    return refused({ problem: "answer-not-json" });
  }
  const field = mismatchOf(answerSchema(), answer.value, "");
  return field === undefined ? accepted(answer.value as Draft) : refused({ problem: "answer-of-another-shape", field });
}

/**
 * The path of the first part of `value` that is not of `schema`'s shape, or nothing when all of it is. A property an
 * object lacks is named by its path, as is one the schema does not have.
 */
export function mismatchOf(schema: Schema, value: unknown, path: string): string | undefined {
  if ("anyOf" in schema) {
    return schema.anyOf.some((each) => mismatchOf(each, value, path) === undefined) ? undefined : path;
  }
  switch (schema.type) {
    case "string":
      return isText(value) && (schema.enum === undefined || schema.enum.includes(value)) ? undefined : path;
    case "integer":
      return Number.isSafeInteger(value) ? undefined : path;
    case "array":
      return Array.isArray(value)
        ? value.map((each, index) => mismatchOf(schema.items, each, `${path}[${index}]`)).find(isPath)
        : path;
    case "object":
      return objectMismatch(schema, value, path);
  }
}

function objectMismatch(schema: ObjectSchema, value: unknown, path: string): string | undefined {
  const at = (name: string) => (path === "" ? name : `${path}.${name}`);
  const inside = Object.entries(schema.properties)
    .map(([name, each]) => mismatchOf(each, fieldOf(value, name), at(name)))
    .find(isPath);
  if (inside !== undefined) {
    return inside;
  }
  // Every property held, so the value is an object.
  const other = Object.keys(value as object).find((name) => !Object.hasOwn(schema.properties, name));
  return other === undefined ? undefined : at(other);
}

function object(properties: Readonly<Record<string, Schema>>): Schema {
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}

function isPath(path: string | undefined): path is string {
  return path !== undefined;
}
