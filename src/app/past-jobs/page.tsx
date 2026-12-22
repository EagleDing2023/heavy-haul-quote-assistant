import type { Metadata } from "next";
import { PastJobs } from "../../components/PastJobs.tsx";

export const metadata: Metadata = { title: "Past jobs" };

export default function Page() {
  return <PastJobs />;
}
