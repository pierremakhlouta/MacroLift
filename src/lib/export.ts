import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type TableName = keyof Database["public"]["Tables"];

// Typed as a full record so a new table can't be forgotten: leaving one out fails the type check.
// Exercises and foods include the built-in ones, so every id in the file can be looked up in it.
const TABLES: Record<TableName, true> = {
  profiles: true,
  nutrition_targets: true,
  exercises: true,
  routines: true,
  routine_exercises: true,
  workout_sessions: true,
  session_exercises: true,
  workout_sets: true,
  weight_entries: true,
  body_measurements: true,
  foods: true,
  meal_templates: true,
  meal_template_items: true,
  nutrition_days: true,
  diary_entries: true,
};
export const EXPORT_TABLES = Object.keys(TABLES) as TableName[];

type Row = { id: string } & Record<string, unknown>;
export type DataExport = { app: "MacroLift"; format: 1; exported_at: string; units: string; tables: Record<TableName, Row[]> };

/** All rows of a table the signed-in user can see (Row Level Security limits them to their own). */
async function readAll(db: SupabaseClient<Database>, table: TableName, pageSize: number): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    // Continue after the last id rather than by offset, so edits meanwhile can't skip or repeat rows.
    let query = db.from(table).select("*").order("id").limit(pageSize);
    if (rows.length) query = query.gt("id", rows[rows.length - 1].id);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    rows.push(...(data as unknown as Row[]));
    if (data.length < pageSize) return rows;
  }
}

/** Everything in the account. Fails as a whole if any table can't be read: never a partial file. */
export async function exportAllData(db: SupabaseClient<Database>, pageSize = 1000): Promise<DataExport> {
  const entries = await Promise.all(EXPORT_TABLES.map(async (t) => [t, await readAll(db, t, pageSize)] as const));
  return {
    app: "MacroLift",
    format: 1,
    exported_at: new Date().toISOString(),
    units: "Weights are in kg, lengths in cm, distances in metres and durations in seconds.",
    tables: Object.fromEntries(entries) as DataExport["tables"],
  };
}
