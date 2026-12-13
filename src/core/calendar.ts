/** A calendar appointment on a São Paulo day, with no calendar ids, descriptions or other private metadata. */
export type Appointment = {
  readonly title: string;
  readonly job: string;
  readonly day: string;
  readonly time: string | undefined;
  readonly state: "Marcado" | "Cancelado" | "Realizado" | "Faltou";
};
export type Calendar = { readonly events: readonly Appointment[]; readonly omitted: number };
