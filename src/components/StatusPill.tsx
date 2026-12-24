import clsx from "clsx";
import type { TaskStatus } from "@/lib/types";

// Tag palette (bg / ink pairs) from the reference token set.
const styles: Record<TaskStatus, string> = {
  running: "bg-tag-blue text-tag-blue-ink",
  "needs-you": "bg-tag-orange text-tag-orange-ink",
  done: "bg-tag-green text-tag-green-ink",
  failed: "bg-tag-red text-tag-red-ink",
};

const labels: Record<TaskStatus, string> = {
  running: "Running",
  "needs-you": "Needs you",
  done: "Done",
  failed: "Failed",
};

export function StatusPill({ status }: { status: TaskStatus }) {
  return (
    <span className={clsx("inline-flex h-[22px] shrink-0 items-center rounded-full px-2.5 text-micro font-medium", styles[status])}>
      {labels[status]}
    </span>
  );
}
