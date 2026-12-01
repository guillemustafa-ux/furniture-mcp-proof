import { DurableObject } from "cloudflare:workers";
import { type ItemInput, type ProjectInfo, type ProjectStore, type StoredItem, projectKey } from "./projects";

/**
 * One instance per signed-in user (addressed by idFromName(userId)), backed by its own
 * SQLite database. A Durable Object runs one request at a time, so parallel tool calls
 * from the model cannot lose each other's writes.
 */
export class UserProjects extends DurableObject<Env> implements ProjectStore {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS items (
			project_key TEXT NOT NULL,
			project_name TEXT NOT NULL,
			piece_id TEXT NOT NULL,
			quantity INTEGER NOT NULL,
			note TEXT,
			updated_at TEXT NOT NULL,
			PRIMARY KEY (project_key, piece_id)
		)`);
	}

	async upsertItems(project: string, items: ItemInput[]): Promise<void> {
		const key = projectKey(project);
		const now = new Date().toISOString();
		this.ctx.storage.transactionSync(() => {
			const existing = this.ctx.storage.sql
				.exec<{ project_name: string }>("SELECT project_name FROM items WHERE project_key = ? LIMIT 1", key)
				.toArray()[0];
			const name = existing?.project_name ?? project.trim().replace(/\s+/g, " ");
			for (const item of items) {
				this.ctx.storage.sql.exec(
					`INSERT INTO items (project_key, project_name, piece_id, quantity, note, updated_at)
					 VALUES (?, ?, ?, ?, ?, ?)
					 ON CONFLICT (project_key, piece_id) DO UPDATE SET
					   quantity = excluded.quantity,
					   note = COALESCE(excluded.note, items.note),
					   updated_at = excluded.updated_at`,
					key,
					name,
					item.piece_id,
					item.quantity,
					item.note,
					now,
				);
			}
		});
	}

	async listItems(project: string): Promise<{ name: string; items: StoredItem[] } | null> {
		const rows = this.ctx.storage.sql
			.exec<{ project_name: string; piece_id: string; quantity: number; note: string | null; updated_at: string }>(
				"SELECT project_name, piece_id, quantity, note, updated_at FROM items WHERE project_key = ? ORDER BY updated_at, piece_id",
				projectKey(project),
			)
			.toArray();
		if (!rows.length) return null;
		return {
			name: rows[0].project_name,
			items: rows.map(({ piece_id, quantity, note, updated_at }) => ({ piece_id, quantity, note, updated_at })),
		};
	}

	async listProjects(): Promise<ProjectInfo[]> {
		return this.ctx.storage.sql
			.exec<{ name: string; item_count: number; updated_at: string }>(
				`SELECT MIN(project_name) AS name, COUNT(*) AS item_count, MAX(updated_at) AS updated_at
				 FROM items GROUP BY project_key ORDER BY updated_at DESC`,
			)
			.toArray();
	}
}
