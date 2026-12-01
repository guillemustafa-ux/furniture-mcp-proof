import { type Piece, findPiece } from "./catalog";

export interface ItemInput {
	piece_id: string;
	quantity: number;
	note: string | null;
}

export interface StoredItem {
	piece_id: string;
	quantity: number;
	note: string | null;
	updated_at: string;
}

export interface ProjectInfo {
	name: string;
	item_count: number;
	updated_at: string;
}

/**
 * Storage for ONE user's projects. The server only ever obtains a store through
 * `projectsFor(userId)` with the id from the OAuth token, so there is no way to
 * name another user's data from a tool call.
 */
export interface ProjectStore {
	/** Insert or replace quantities; an omitted note keeps the stored one. */
	upsertItems(project: string, items: ItemInput[]): Promise<void>;
	listItems(project: string): Promise<{ name: string; items: StoredItem[] } | null>;
	listProjects(): Promise<ProjectInfo[]>;
}

/** Project names are matched case- and whitespace-insensitively. */
export function projectKey(name: string): string {
	return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export interface ProjectLine {
	piece_id: string;
	name: string;
	category: Piece["category"];
	location: Piece["location"];
	quantity: number;
	unit_price_usd: number;
	line_total_usd: number;
	stock: number;
	note: string | null;
}

export interface ProjectSummary {
	project: string;
	lines: ProjectLine[];
	piece_count: number;
	unit_count: number;
	subtotal_usd: number;
	by_category: Record<string, number>;
	by_location: Record<string, number>;
	stock_warnings: string[];
}

/** Prices and stock come from the live catalog at read time, never from what was saved. */
export function summarizeProject(
	catalog: readonly Piece[],
	project: string,
	items: StoredItem[],
): ProjectSummary {
	const lines: ProjectLine[] = [];
	const stock_warnings: string[] = [];
	const by_category: Record<string, number> = {};
	const by_location: Record<string, number> = {};
	for (const item of items) {
		const piece = findPiece(catalog, item.piece_id);
		if (!piece) {
			stock_warnings.push(`${item.piece_id} is no longer in the catalog and is excluded from the total.`);
			continue;
		}
		const line_total_usd = piece.price_usd * item.quantity;
		lines.push({
			piece_id: piece.id,
			name: piece.name,
			category: piece.category,
			location: piece.location,
			quantity: item.quantity,
			unit_price_usd: piece.price_usd,
			line_total_usd,
			stock: piece.stock,
			note: item.note,
		});
		by_category[piece.category] = (by_category[piece.category] ?? 0) + line_total_usd;
		by_location[piece.location] = (by_location[piece.location] ?? 0) + line_total_usd;
		const warning = stockWarning(piece, item.quantity);
		if (warning) stock_warnings.push(warning);
	}
	return {
		project,
		lines,
		piece_count: lines.length,
		unit_count: lines.reduce((n, l) => n + l.quantity, 0),
		subtotal_usd: lines.reduce((n, l) => n + l.line_total_usd, 0),
		by_category,
		by_location,
		stock_warnings,
	};
}

export function stockWarning(piece: Piece, quantity: number): string | null {
	if (piece.stock <= 0) return `${piece.id} (${piece.name}) is out of stock.`;
	if (quantity > piece.stock) return `${piece.id} (${piece.name}): ${quantity} requested, only ${piece.stock} in stock.`;
	return null;
}
