/** One row of the `outreach` tab. Timestamps are IST strings, "YYYY-MM-DD HH:MM". */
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
