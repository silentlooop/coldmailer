/** One row of the `outreach` tab. Timestamps are IST strings, "YYYY-MM-DD HH:MM". */
export const COLUMNS = [
  "name", "email", "company", "template", "status", "sent_at",
  "followup_1_at", "followup_2_at", "replied_at", "message_ids", "notes",
] as const;

export type Contact = {
  name: string;
  email: string;
  company: string;
  template: string;
  status: Status;
  sent_at: string;
  followup_1_at: string;
  followup_2_at: string;
  replied_at: string;
  message_ids: string;
  notes: string;
};

/** A blank status cell means queued. */
export type Status =
  | "" | "sent" | "followup_1" | "followup_2" | "no_reply" | "replied" | "bounced" | "skip";

/** Enough of a row to find it again, since rows can move in the sheet. */
export type ContactRef = Pick<Contact, "email" | "company" | "message_ids" | "status">;
