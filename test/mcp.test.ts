import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "agents/mcp/server";
import { beforeEach, describe, expect, it } from "vitest";
import { CATALOG } from "../src/catalog";
import type { ProjectStore } from "../src/projects";
import { createServer } from "../src/server";
import { memoryProjects } from "./memory-store";

type CallResult = {
	content: { type: string; text?: string }[];
	structuredContent?: Record<string, any>;
	isError?: boolean;
};

let projectsFor: (userId: string) => ProjectStore;

beforeEach(() => {
	projectsFor = memoryProjects();
});

/**
 * An MCP client talking to the real stateless handler over Streamable HTTP. `userId` plays
 * the role of the props the OAuth provider attaches to a verified token in production.
 */
async function connect(userId?: string) {
	const handler = createMcpHandler(
		() => createServer({ catalog: CATALOG, publicBaseUrl: "https://example.test", projectsFor }),
		userId ? { authContext: { props: { userId } } } : {},
	);
	const transport = new StreamableHTTPClientTransport(new URL("http://localhost/mcp"), {
		// Node's Request does not add a Host header; the handler validates it like workerd sees it.
		fetch: (url, init) => {
			const request = new Request(url, init);
			request.headers.set("host", "localhost");
			return handler.fetch(request);
		},
	});
	const client = new Client({ name: "test-client", version: "1.0.0" });
	await client.connect(transport);
	return {
		call: async (name: string, args: Record<string, unknown> = {}) =>
			(await client.callTool({ name, arguments: args })) as CallResult,
		client,
	};
}

const text = (r: CallResult) => r.content.map((c) => c.text ?? "").join("\n");

describe("tool surface", () => {
	it("exposes the five tools with read-only and idempotency hints", async () => {
		const { client } = await connect("alice@example.com");
		const { tools } = await client.listTools();
		const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
		expect(Object.keys(byName).sort()).toEqual(
			["get_piece", "list_project", "project_cost_summary", "save_to_project", "search_pieces"].sort(),
		);
		for (const name of ["search_pieces", "get_piece", "list_project", "project_cost_summary"]) {
			expect(byName[name].annotations?.readOnlyHint).toBe(true);
		}
		expect(byName.save_to_project.annotations?.readOnlyHint).toBe(false);
		expect(byName.save_to_project.annotations?.idempotentHint).toBe(true);
	});
});

describe("search_pieces and get_piece", () => {
	it("answers the walnut sideboard request with compact rows and structured results", async () => {
		const { call } = await connect("alice@example.com");
		const r = await call("search_pieces", {
			category: "sideboard",
			material: "walnut",
			max_width_cm: 180,
			max_price_usd: 4000,
		});
		expect(r.isError).toBeFalsy();
		expect(text(r)).toContain("5 piece(s) match");
		expect(r.structuredContent?.items.map((p: { id: string }) => p.id)).toEqual([
			"SB-111",
			"SB-105",
			"SB-101",
			"SB-108",
			"SB-102",
		]);
		expect(r.structuredContent?.next_cursor).toBeNull();
	});

	it("pages with next_cursor through the protocol", async () => {
		const { call } = await connect("alice@example.com");
		const first = await call("search_pieces", { category: "dining_chair", limit: 4 });
		expect(first.structuredContent?.items).toHaveLength(4);
		const second = await call("search_pieces", {
			category: "dining_chair",
			limit: 4,
			cursor: first.structuredContent?.next_cursor,
		});
		const ids = [...first.structuredContent?.items, ...second.structuredContent?.items].map((p: { id: string }) => p.id);
		expect(new Set(ids).size).toBe(8);
	});

	it("returns a tool error, not a crash, for a cursor from another search", async () => {
		const { call } = await connect("alice@example.com");
		const first = await call("search_pieces", { category: "dining_chair", limit: 4 });
		const r = await call("search_pieces", { category: "sideboard", limit: 4, cursor: first.structuredContent?.next_cursor });
		expect(r.isError).toBe(true);
		expect(text(r)).toMatch(/different filters/);
	});

	it("explains which filter to relax when nothing matches", async () => {
		const { call } = await connect("alice@example.com");
		const r = await call("search_pieces", { category: "sideboard", material: "walnut", max_width_cm: 180, max_price_usd: 1500 });
		expect(r.isError).toBeFalsy();
		expect(text(r)).toContain("0 pieces match");
		expect(text(r)).toContain("max_price_usd: raise to 1950");
	});

	it("rejects values outside the enums before the handler runs", async () => {
		const { call } = await connect("alice@example.com");
		const r = await call("search_pieces", { material: "plywood" });
		expect(r.isError).toBe(true);
	});

	it("get_piece returns specs and image URLs, and a useful error for an unknown id", async () => {
		const { call } = await connect("alice@example.com");
		const r = await call("get_piece", { piece_id: "sb-101" });
		expect(text(r)).toContain("SB-101 — Low walnut credenza");
		expect(r.structuredContent?.images).toEqual([
			"https://example.test/images/SB-101/1.svg",
			"https://example.test/images/SB-101/2.svg",
		]);
		const missing = await call("get_piece", { piece_id: "XX-999" });
		expect(missing.isError).toBe(true);
		expect(text(missing)).toMatch(/search_pieces/);
	});
});

describe("projects", () => {
	it("keeps each user's projects invisible to other users", async () => {
		const alice = await connect("alice@example.com");
		const bob = await connect("bob@example.com");
		const saved = await alice.call("save_to_project", {
			project: "Hayes residence",
			items: [{ piece_id: "SB-101" }, { piece_id: "CH-401", quantity: 6, note: "client likes the leather" }],
		});
		expect(saved.isError).toBeFalsy();

		const bobProjects = await bob.call("list_project");
		expect(bobProjects.structuredContent?.projects).toEqual([]);
		const bobLookup = await bob.call("list_project", { project: "Hayes residence" });
		expect(bobLookup.isError).toBe(true);
		const bobSummary = await bob.call("project_cost_summary", { project: "Hayes residence" });
		expect(bobSummary.isError).toBe(true);

		const aliceList = await alice.call("list_project", { project: "hayes RESIDENCE" });
		expect(aliceList.structuredContent?.lines.map((l: { piece_id: string }) => l.piece_id).sort()).toEqual([
			"CH-401",
			"SB-101",
		]);
	});

	it("totals a project at catalog prices, split by category and showroom", async () => {
		const { call } = await connect("alice@example.com");
		await call("save_to_project", {
			project: "Loft",
			items: [{ piece_id: "SB-101" }, { piece_id: "CH-401", quantity: 6 }, { piece_id: "CH-405", quantity: 3 }],
		});
		const r = await call("project_cost_summary", { project: "Loft" });
		const s = r.structuredContent!;
		expect(s.subtotal_usd).toBe(3450 + 6 * 690 + 3 * 890);
		expect(s.by_category).toEqual({ sideboard: 3450, dining_chair: 6 * 690 + 3 * 890 });
		expect(s.by_location).toEqual({ "Los Angeles": 3450 + 6 * 690 + 3 * 890 });
		expect(s.stock_warnings).toEqual(["CH-405 (Steel and leather chair): 3 requested, only 2 in stock."]);
	});

	it("is idempotent: saving the same items twice does not double the quantities", async () => {
		const { call } = await connect("alice@example.com");
		const args = { project: "Loft", items: [{ piece_id: "CH-401", quantity: 6 }] };
		await call("save_to_project", args);
		const again = await call("save_to_project", args);
		expect(again.structuredContent?.subtotal_usd).toBe(6 * 690);
	});

	it("saves nothing when one id in the batch is unknown", async () => {
		const { call } = await connect("alice@example.com");
		const r = await call("save_to_project", { project: "Loft", items: [{ piece_id: "SB-101" }, { piece_id: "NOPE-1" }] });
		expect(r.isError).toBe(true);
		expect(text(r)).toContain("NOPE-1");
		const list = await call("list_project");
		expect(list.structuredContent?.projects).toEqual([]);
	});

	it("refuses project tools when the request carries no signed-in user", async () => {
		const { call } = await connect(undefined);
		const r = await call("save_to_project", { project: "Loft", items: [{ piece_id: "SB-101" }] });
		expect(r.isError).toBe(true);
		expect(text(r)).toMatch(/No signed-in user/);
	});
});
