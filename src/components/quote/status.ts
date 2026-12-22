import type { QuoteStatus } from "../../lib/types.ts";

export const STATUS_NAMES: Record<QuoteStatus, string> = {
  new: "New", waiting: "Waiting for customer", sent: "Price sent", won: "Won", lost: "Lost", ignored: "Not a quote",
};
