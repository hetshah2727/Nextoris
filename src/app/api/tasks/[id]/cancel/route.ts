import { cancelJob } from "@/lib/codexJobs";

export async function POST(request: Request) {
  const segments = new URL(request.url).pathname.split("/").filter(Boolean);
  const id = decodeURIComponent(segments[segments.length - 2]);
  return cancelJob(id)
    ? Response.json({ stopped: true })
    : Response.json({ error: "This task is not running." }, { status: 409 });
}
