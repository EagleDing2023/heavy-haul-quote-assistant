import type { Metadata } from "next";
import { RatesForm } from "../../components/RatesForm.tsx";

export const metadata: Metadata = { title: "Rates" };

export default function Page() {
  return <RatesForm />;
}
