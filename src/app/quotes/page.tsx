import type { Metadata } from "next";
import { QuotesLog } from "../../components/QuotesLog.tsx";

export const metadata: Metadata = { title: "Quotes" };

export default function Page() {
  return <QuotesLog />;
}
