import { connection } from "next/server";
import type { Project } from "@/lib/types";

const colors = ["bar-yellow", "bar-purple", "sky", "sage", "apricot"];

export async function GET() {
  await connection();
  try {
    const projects: Project[] = JSON.parse(process.env.NEXTORIS_PROJECTS_JSON || "[]");
    return Response.json(projects.map((project, index) => {
      const color = colors[index % colors.length];
      return {
        ...project,
        aliases: project.aliases ?? [],
        color: project.color || `var(--color-${color})`,
      };
    }));
  } catch {
    return Response.json({ error: "NEXTORIS_PROJECTS_JSON must contain a project list." }, { status: 500 });
  }
}
