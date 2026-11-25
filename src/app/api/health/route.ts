import { Pool } from "pg";

let pool: Pool | undefined;

async function checkDb(): Promise<boolean> {
  try {
    pool ??= new Pool({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 3000,
    });
    await pool.query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}

export async function GET() {
  const db = await checkDb();
  return Response.json({ ok: true, db }, { status: db ? 200 : 503 });
}
