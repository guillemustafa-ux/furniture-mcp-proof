import { McpServer } from "@modelcontextprotocol/server";
import { getMcpAuthContext } from "agents/mcp/server";
import { z } from "zod";
import { CATEGORIES, LOCATIONS, MATERIALS, type Piece, findPiece } from "./catalog";
import { type ProjectStore, stockWarning, summarizeProject } from "./projects";
import { CursorError, type Relaxation, type SearchFilters, activeFilters, searchPage, suggestRelaxations } from "./search";

export interface ServerDeps {
	catalog: readonly Piece[];
	/** Origin used to build image URLs, e.g. https://furniture-mcp-proof.example.workers.dev */
	publicBaseUrl: string;
	/** The ONLY way to reach project data: one store per authenticated user id. */
	projectsFor: (userId: string) => ProjectStore;
}

type ToolResult = {
	content: { type: "text"; text: string }[];
	structuredContent?: Record<string, unknown>;
	isError?: boolean;
};

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const dims = (p: Piece) => `${p.width_cm}×${p.depth_cm}×${p.height_cm} cm`;
const stockLabel = (p: Piece) => (p.stock > 0 ? `in stock (${p.stock})` : "out of stock");

function ok(text: string, structuredContent: Record<string, unknown>): ToolResult {
	return { content: [{ type: "text", text }], structuredContent };
}

function fail(text: string): ToolResult {
	return { content: [{ type: "text", text }], isError: true };
}

function currentUserId(): string | null {
	const id = getMcpAuthContext()?.props?.userId;
	return typeof id === "string" && id.length > 0 ? id : null;
}

const NOT_SIGNED_IN = "No signed-in user on this connection. Reconnect the MCP server to sign in.";

function compactRow(p: Piece): string {
	return [p.id, p.name, p.maker, p.materials.join("+"), dims(p), usd(p.price_usd), stockLabel(p), p.location].join(" | ");
}

function compactPiece(p: Piece) {
	return {
		id: p.id,
		name: p.name,
		maker: p.maker,
		materials: p.materials,
		width_cm: p.width_cm,
		depth_cm: p.depth_cm,
		height_cm: p.height_cm,
		price_usd: p.price_usd,
		stock: p.stock,
		location: p.location,
	};
}

function describeFilters(f: SearchFilters): string {
	const entries = Object.entries(activeFilters(f));
	return entries.length ? entries.map(([k, v]) => `${k}=${v}`).join(", ") : "no filters";
}

function describeRelaxation(r: Relaxation): string {
	if ("raise_to" in r) {
		return `${r.filter}: raise to ${r.raise_to} → ${r.matches_at_that_value} match(es); without this filter: ${r.matches_without_filter}`;
	}
	return `${r.filter}: remove → ${r.matches_without_filter} match(es)`;
}

const dimension = (what: string) =>
	z
		.number()
		.positive()
		.max(1000)
		.optional()
		.describe(`Maximum ${what} in centimeters, inclusive (≤). Convert inches with 1 in = 2.54 cm.`);

const searchInput = z.object({
	category: z.enum(CATEGORIES).optional().describe("Type of piece."),
	material: z
		.enum(MATERIALS)
		.optional()
		.describe("Pieces that use this material anywhere: 'walnut' also matches a walnut-and-brass sideboard."),
	max_width_cm: dimension("width"),
	max_depth_cm: dimension("depth"),
	max_height_cm: dimension("height"),
	max_price_usd: z.number().positive().optional().describe("Maximum unit price in US dollars, inclusive (≤)."),
	in_stock: z
		.boolean()
		.optional()
		.describe("true = only pieces with stock right now. Omit to include sold-out and made-to-order pieces."),
	location: z.enum(LOCATIONS).optional().describe("Showroom the piece ships from."),
	limit: z.number().int().min(1).max(25).default(8).describe("Results per page (1-25)."),
	cursor: z
		.string()
		.optional()
		.describe("next_cursor from the previous page. Only valid with exactly the same filters."),
});

const projectName = z.string().trim().min(1).max(80);

export function createServer(deps: ServerDeps): McpServer {
	const { catalog, publicBaseUrl, projectsFor } = deps;
	const server = new McpServer({ name: "furniture-catalog", version: "1.0.0" });

	server.registerTool(
		"search_pieces",
		{
			title: "Search the furniture catalog",
			description:
				"Find furniture with structured filters. Use it first for requests like 'a walnut sideboard under 180 cm wide for under $4,000'. " +
				"Size and price limits are inclusive (≤). Results come cheapest first, one compact row per piece; call get_piece for full specs and images. " +
				"If nothing matches, the result says which single filter to relax and to what value.",
			inputSchema: searchInput,
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async (input) => {
			const { limit, cursor, ...filters } = input;
			let page;
			try {
				page = searchPage(catalog, filters, { limit, cursor });
			} catch (e) {
				if (e instanceof CursorError) return fail(e.message);
				throw e;
			}
			const applied = activeFilters(filters);
			if (page.total === 0) {
				const relaxations = suggestRelaxations(catalog, filters);
				const advice = relaxations.length
					? `Closest single-filter changes:\n${relaxations.slice(0, 4).map((r) => `- ${describeRelaxation(r)}`).join("\n")}`
					: "No single filter change produces a match; remove several filters.";
				return ok(`0 pieces match ${describeFilters(filters)}.\n${advice}`, {
					total: 0,
					filters: applied,
					items: [],
					next_cursor: null,
					relaxations,
				});
			}
			const from = page.offset + 1;
			const to = page.offset + page.items.length;
			const lines = [
				`${page.total} piece(s) match ${describeFilters(filters)}. Showing ${from}-${to}, cheapest first.`,
				"id | name | maker | materials | W×D×H | price | stock | ships from",
				...page.items.map(compactRow),
			];
			if (page.next_cursor) lines.push(`More results: call again with the same filters and cursor="${page.next_cursor}".`);
			return ok(lines.join("\n"), {
				total: page.total,
				filters: applied,
				items: page.items.map(compactPiece),
				next_cursor: page.next_cursor,
			});
		},
	);

	server.registerTool(
		"get_piece",
		{
			title: "Get one piece",
			description: "Full specs, description and image URLs for one catalog piece, by the id that search_pieces returns.",
			inputSchema: z.object({ piece_id: z.string().min(1).describe("Catalog id such as 'SB-101'.") }),
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async ({ piece_id }) => {
			const p = findPiece(catalog, piece_id);
			if (!p) return fail(`No piece with id "${piece_id}". Ids look like SB-101; use search_pieces to find them.`);
			const images = [1, 2].map((n) => `${publicBaseUrl}/images/${p.id}/${n}.svg`);
			const text = [
				`${p.id} — ${p.name}`,
				`Category: ${p.category} | Maker: ${p.maker} | Period: ${p.period}`,
				`Materials: ${p.materials.join(", ")}`,
				`Size: ${dims(p)} (W×D×H)`,
				`Price: ${usd(p.price_usd)} | Stock: ${stockLabel(p)} | Ships from: ${p.location}`,
				`Description: ${p.description}`,
				`Images (placeholders): ${images.join(" , ")}`,
			].join("\n");
			return ok(text, { ...p, images });
		},
	);

	server.registerTool(
		"save_to_project",
		{
			title: "Save pieces to a project",
			description:
				"Save one or more pieces to one of the signed-in user's projects; the project is created if it does not exist. " +
				"Saving a piece that is already there replaces its quantity (a missing note keeps the old note), so repeating a call is safe. " +
				"Put several pieces in one call instead of calling once per piece.",
			inputSchema: z.object({
				project: projectName.describe("Project name, e.g. 'Hayes residence - dining room'. Not case-sensitive."),
				items: z
					.array(
						z.object({
							piece_id: z.string().min(1).describe("Catalog id such as 'SB-101'."),
							quantity: z.number().int().min(1).max(100).default(1),
							note: z.string().max(280).optional().describe("Optional note for the designer, e.g. 'client prefers this one'."),
						}),
					)
					.min(1)
					.max(20),
			}),
			annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
		},
		async ({ project, items }) => {
			const userId = currentUserId();
			if (!userId) return fail(NOT_SIGNED_IN);
			const unknown = items.filter((i) => !findPiece(catalog, i.piece_id)).map((i) => i.piece_id);
			if (unknown.length) {
				return fail(`Nothing was saved. Unknown piece id(s): ${unknown.join(", ")}. Use search_pieces to find valid ids.`);
			}
			const normalized = items.map((i) => ({
				piece_id: findPiece(catalog, i.piece_id)!.id,
				quantity: i.quantity,
				note: i.note ?? null,
			}));
			const store = projectsFor(userId);
			await store.upsertItems(project, normalized);
			const saved = await store.listItems(project);
			const summary = summarizeProject(catalog, saved?.name ?? project, saved?.items ?? []);
			const warnings = normalized
				.map((i) => stockWarning(findPiece(catalog, i.piece_id)!, i.quantity))
				.filter((w): w is string => w !== null);
			const text = [
				`Saved ${normalized.length} piece(s) to "${summary.project}". The project now has ${summary.piece_count} piece(s), subtotal ${usd(summary.subtotal_usd)}.`,
				...warnings.map((w) => `Warning: ${w}`),
			].join("\n");
			return ok(text, { project: summary.project, saved: normalized, piece_count: summary.piece_count, subtotal_usd: summary.subtotal_usd, warnings });
		},
	);

	server.registerTool(
		"list_project",
		{
			title: "List a project, or all projects",
			description:
				"With a project name: the pieces saved in it with quantities, current prices and stock. Without one: the signed-in user's projects.",
			inputSchema: z.object({
				project: projectName.optional().describe("Project name. Omit to list all of the user's projects."),
			}),
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async ({ project }) => {
			const userId = currentUserId();
			if (!userId) return fail(NOT_SIGNED_IN);
			const store = projectsFor(userId);
			if (!project) {
				const projects = await store.listProjects();
				if (!projects.length) return ok("You have no projects yet. save_to_project creates one.", { projects: [] });
				const text = projects.map((p) => `- ${p.name}: ${p.item_count} piece(s), updated ${p.updated_at}`).join("\n");
				return ok(`Your projects:\n${text}`, { projects });
			}
			const found = await store.listItems(project);
			if (!found) {
				const names = (await store.listProjects()).map((p) => p.name);
				return fail(
					`No project named "${project}".` + (names.length ? ` Your projects: ${names.join(", ")}.` : " You have no projects yet."),
				);
			}
			const s = summarizeProject(catalog, found.name, found.items);
			const text = [
				`"${s.project}": ${s.piece_count} piece(s), subtotal ${usd(s.subtotal_usd)}.`,
				...s.lines.map(
					(l) =>
						`${l.piece_id} | ${l.name} | qty ${l.quantity} × ${usd(l.unit_price_usd)} = ${usd(l.line_total_usd)} | ${l.stock > 0 ? `in stock (${l.stock})` : "out of stock"}` +
						(l.note ? ` | note: ${l.note}` : ""),
				),
			].join("\n");
			return ok(text, { project: s.project, lines: s.lines, subtotal_usd: s.subtotal_usd });
		},
	);

	server.registerTool(
		"project_cost_summary",
		{
			title: "Cost summary for a project",
			description:
				"Totals for one project at current catalog prices: subtotal, split by category and by the showroom each piece ships from, plus stock problems to resolve before ordering.",
			inputSchema: z.object({ project: projectName.describe("Project name.") }),
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async ({ project }) => {
			const userId = currentUserId();
			if (!userId) return fail(NOT_SIGNED_IN);
			const found = await projectsFor(userId).listItems(project);
			if (!found) return fail(`No project named "${project}". Call list_project without arguments to see your projects.`);
			const s = summarizeProject(catalog, found.name, found.items);
			const split = (r: Record<string, number>) =>
				Object.entries(r)
					.sort((a, b) => b[1] - a[1])
					.map(([k, v]) => `${k} ${usd(v)}`)
					.join(", ");
			const text = [
				`"${s.project}": ${s.piece_count} piece(s), ${s.unit_count} unit(s), subtotal ${usd(s.subtotal_usd)} (prices before tax and delivery).`,
				`By category: ${split(s.by_category) || "none"}`,
				`By showroom: ${split(s.by_location) || "none"}`,
				s.stock_warnings.length ? `Stock issues:\n${s.stock_warnings.map((w) => `- ${w}`).join("\n")}` : "Stock issues: none",
			].join("\n");
			return ok(text, { ...s });
		},
	);

	return server;
}
