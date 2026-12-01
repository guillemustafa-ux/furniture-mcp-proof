import { type ItemInput, type ProjectInfo, type ProjectStore, type StoredItem, projectKey } from "../src/projects";

/** In-memory stand-in for the UserProjects Durable Object, with the same upsert rules. */
export class MemoryProjectStore implements ProjectStore {
	private projects = new Map<string, { name: string; items: Map<string, StoredItem> }>();
	private clock = 0;

	async upsertItems(project: string, items: ItemInput[]): Promise<void> {
		const key = projectKey(project);
		const entry = this.projects.get(key) ?? { name: project.trim().replace(/\s+/g, " "), items: new Map() };
		const updated_at = new Date(Date.UTC(2026, 0, 1) + ++this.clock * 1000).toISOString();
		for (const item of items) {
			const previous = entry.items.get(item.piece_id);
			entry.items.set(item.piece_id, {
				piece_id: item.piece_id,
				quantity: item.quantity,
				note: item.note ?? previous?.note ?? null,
				updated_at,
			});
		}
		this.projects.set(key, entry);
	}

	async listItems(project: string) {
		const entry = this.projects.get(projectKey(project));
		return entry ? { name: entry.name, items: [...entry.items.values()] } : null;
	}

	async listProjects(): Promise<ProjectInfo[]> {
		return [...this.projects.values()].map((p) => ({
			name: p.name,
			item_count: p.items.size,
			updated_at: [...p.items.values()].map((i) => i.updated_at).sort().at(-1) ?? "",
		}));
	}
}

/** One store per user id, like env.USER_PROJECTS.idFromName(userId). */
export function memoryProjects() {
	const stores = new Map<string, MemoryProjectStore>();
	return (userId: string): ProjectStore => {
		let store = stores.get(userId);
		if (!store) {
			store = new MemoryProjectStore();
			stores.set(userId, store);
		}
		return store;
	};
}
