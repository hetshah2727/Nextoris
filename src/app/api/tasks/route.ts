import { connection } from "next/server";
import { Pool } from "pg";
import type { ChatItem, Task } from "@/lib/types";

let pool: Pool | undefined;

export async function GET(request: Request) {
  await connection();
  const id = new URL(request.url).searchParams.get("id");
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return id === null ? Response.json([]) : Response.json({ error: "No such task." }, { status: 404 });
  }

  if (!pool) {
    pool = new Pool({ connectionString: databaseUrl, max: 5, connectionTimeoutMillis: 5_000 });
    pool.on("error", (error) => console.error("Idle PostgreSQL connection failed", error.message));
  }
  try {
    if (id === null) {
      const { rows } = await pool.query<{ payload: Task }>(
        "SELECT payload FROM tasks ORDER BY created_at_ms DESC, id",
      );
      return Response.json(rows.map(({ payload }) => payload));
    }

    const { rows } = await pool.query<{ task: Task; items: ChatItem[] }>(
      `SELECT t.payload AS task,
              COALESCE(
                (SELECT jsonb_agg(c.payload ORDER BY c.sequence) FROM chat_items c WHERE c.task_id = t.id),
                '[]'::jsonb
              ) AS items
         FROM tasks t
        WHERE t.id = $1`,
      [id],
    );
    if (!rows[0]) return Response.json({ error: "No such task." }, { status: 404 });
    return Response.json(rows[0]);
  } catch {
    return Response.json({ error: "Could not load task history from PostgreSQL." }, { status: 503 });
  }
}
