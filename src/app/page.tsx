import { Suspense } from "react";
import { Inbox } from "../components/Inbox.tsx";

export default function Page() {
  return (
    <Suspense>
      <Inbox />
    </Suspense>
  );
}
