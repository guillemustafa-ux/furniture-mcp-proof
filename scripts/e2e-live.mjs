// End-to-end check against a deployed instance: OAuth (dynamic client registration,
// authorization code + PKCE, consent) and MCP tool calls as two different users.
// Usage: node scripts/e2e-live.mjs https://<worker>.workers.dev
import { createHash, randomBytes } from "node:crypto";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const base = process.argv[2];
if (!base) {
	console.error("Usage: node scripts/e2e-live.mjs <base-url>");
	process.exit(2);
}
const mcpUrl = new URL("/mcp", base).href;
const redirectUri = "http://localhost:53682/callback";
const run = randomBytes(4).toString("hex");
let failures = 0;

function check(name, condition, detail = "") {
	console.log(`${condition ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
	if (!condition) failures++;
}

const b64url = (buf) => Buffer.from(buf).toString("base64url");

async function register() {
	const res = await fetch(new URL("/register", base), {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			client_name: "furniture-e2e",
			redirect_uris: [redirectUri],
			token_endpoint_auth_method: "none",
			grant_types: ["authorization_code", "refresh_token"],
			response_types: ["code"],
		}),
	});
	const body = await res.json();
	check("dynamic client registration", res.status === 201 && typeof body.client_id === "string", `HTTP ${res.status}`);
	return body.client_id;
}

/** Opens the consent page and returns what a browser would hold: the handle and the cookie. */
async function openConsent(clientId, verifier) {
	const challenge = b64url(createHash("sha256").update(verifier).digest());
	const url = new URL("/authorize", base);
	url.search = new URLSearchParams({
		response_type: "code",
		client_id: clientId,
		redirect_uri: redirectUri,
		code_challenge: challenge,
		code_challenge_method: "S256",
		state: `state-${run}`,
		resource: mcpUrl,
	}).toString();
	const res = await fetch(url, { redirect: "manual" });
	const html = await res.text();
	const handle = html.match(/name="handle" value="([^"]+)"/)?.[1];
	const cookie = res.headers
		.getSetCookie()
		.map((c) => c.split(";")[0])
		.join("; ");
	return { status: res.status, html, handle, cookie };
}

async function postConsent(consent, fields) {
	return fetch(new URL("/approve", base), {
		method: "POST",
		redirect: "manual",
		headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: consent.cookie },
		body: new URLSearchParams({ handle: consent.handle, ...fields }).toString(),
	});
}

async function signIn(clientId, email) {
	const verifier = b64url(randomBytes(32));
	const consent = await openConsent(clientId, verifier);
	check(`consent page for ${email}`, consent.status === 200 && !!consent.handle && consent.html.includes("Demo sign-in"));
	const approved = await postConsent(consent, { action: "approve", email });
	const location = approved.headers.get("location") ?? "";
	const redirect = new URL(location, base);
	const code = redirect.searchParams.get("code");
	check(
		`approve redirects back with a code (${email})`,
		approved.status === 302 && location.startsWith(redirectUri) && !!code && redirect.searchParams.get("state") === `state-${run}`,
		`HTTP ${approved.status}`,
	);
	const replay = await postConsent(consent, { action: "approve", email });
	check("a consent handle works only once", replay.status === 400, `HTTP ${replay.status}`);

	const wrongVerifier = await fetch(new URL("/token", base), {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			grant_type: "authorization_code",
			code,
			redirect_uri: redirectUri,
			client_id: clientId,
			code_verifier: b64url(randomBytes(32)),
			resource: mcpUrl,
		}).toString(),
	});
	check("token endpoint rejects a wrong PKCE verifier", wrongVerifier.status === 400, `HTTP ${wrongVerifier.status}`);

	// The failed attempt above may have burned the code, so run the flow again for the real token.
	const verifier2 = b64url(randomBytes(32));
	const consent2 = await openConsent(clientId, verifier2);
	const approved2 = await postConsent(consent2, { action: "approve", email });
	const code2 = new URL(approved2.headers.get("location") ?? "", base).searchParams.get("code");
	const tokenRes = await fetch(new URL("/token", base), {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			grant_type: "authorization_code",
			code: code2,
			redirect_uri: redirectUri,
			client_id: clientId,
			code_verifier: verifier2,
			resource: mcpUrl,
		}).toString(),
	});
	const token = await tokenRes.json();
	check(`token exchange with PKCE (${email})`, tokenRes.status === 200 && typeof token.access_token === "string", `HTTP ${tokenRes.status}`);
	return token.access_token;
}

async function mcpClient(accessToken) {
	const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
		requestInit: { headers: { Authorization: `Bearer ${accessToken}` } },
	});
	const client = new Client({ name: "furniture-e2e", version: "1.0.0" });
	await client.connect(transport);
	return client;
}

const text = (r) => r.content.map((c) => c.text ?? "").join("\n");

// 1. Without a token, /mcp must refuse and point to the OAuth metadata.
const anon = await fetch(mcpUrl, {
	method: "POST",
	headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
	body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
});
check(
	"unauthenticated /mcp is refused with a resource_metadata pointer",
	anon.status === 401 && (anon.headers.get("www-authenticate") ?? "").includes("resource_metadata"),
	`HTTP ${anon.status}`,
);

const prm = await fetch(new URL("/.well-known/oauth-protected-resource/mcp", base));
const prmBody = prm.ok ? await prm.json() : {};
check("protected resource metadata names the /mcp resource", prmBody.resource === mcpUrl, `resource=${prmBody.resource}`);

const clientId = await register();

// 2. Deny must not authorize.
{
	const consent = await openConsent(clientId, b64url(randomBytes(32)));
	const denied = await postConsent(consent, { action: "deny" });
	const location = new URL(denied.headers.get("location") ?? "/", base);
	check(
		"deny returns access_denied and no code",
		denied.status === 302 && location.searchParams.get("error") === "access_denied" && !location.searchParams.has("code"),
		`HTTP ${denied.status}`,
	);
}

// 3. Two users, real tokens, real tool calls.
const alice = await mcpClient(await signIn(clientId, `alice-${run}@example.com`));
const bob = await mcpClient(await signIn(clientId, `bob-${run}@example.com`));

const tools = (await alice.listTools()).tools.map((t) => t.name).sort();
check("tools/list", tools.join(",") === "get_piece,list_project,project_cost_summary,save_to_project,search_pieces", tools.join(","));

const search = await alice.callTool({
	name: "search_pieces",
	arguments: { category: "sideboard", material: "walnut", max_width_cm: 180, max_price_usd: 4000 },
});
console.log(`\n${text(search)}\n`);
check("search_pieces: walnut sideboard ≤180 cm, ≤$4,000", text(search).startsWith("5 piece(s) match"));

const save = await alice.callTool({
	name: "save_to_project",
	arguments: { project: "E2E living room", items: [{ piece_id: "SB-101" }, { piece_id: "CH-401", quantity: 6 }] },
});
check("save_to_project as alice", !save.isError, text(save).split("\n")[0]);

const bobList = await bob.callTool({ name: "list_project", arguments: {} });
check("bob does not see alice's project", (bobList.structuredContent?.projects ?? ["?"]).length === 0, text(bobList));

const summary = await alice.callTool({ name: "project_cost_summary", arguments: { project: "e2e LIVING room" } });
check("project_cost_summary as alice", summary.structuredContent?.subtotal_usd === 3450 + 6 * 690, text(summary).split("\n")[0]);

const image = await fetch(new URL("/images/SB-101/1.svg", base));
check("placeholder image is served", image.ok && (image.headers.get("content-type") ?? "").includes("image/svg+xml"));

await alice.close();
await bob.close();
console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
