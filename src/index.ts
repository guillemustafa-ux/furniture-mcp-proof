import { env } from "cloudflare:workers";
import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "agents/mcp/server";
import app from "./app";
import { CATALOG } from "./catalog";
import type { ProjectStore } from "./projects";
import { createServer } from "./server";

export { UserProjects } from "./projects-do";

const mcpHandler = createMcpHandler(() =>
	createServer({
		catalog: CATALOG,
		publicBaseUrl: new URL(env.MCP_RESOURCE).origin,
		projectsFor: (userId) =>
			env.USER_PROJECTS.get(env.USER_PROJECTS.idFromName(userId)) as unknown as ProjectStore,
	}),
);

export default new OAuthProvider<Env>({
	apiRoute: "/mcp",
	apiHandler: {
		fetch(request: Request, env: Env, ctx: ExecutionContext) {
			return mcpHandler(request, env, ctx);
		},
	},
	defaultHandler: app,
	authorizeEndpoint: "/authorize",
	tokenEndpoint: "/token",
	clientRegistrationEndpoint: "/register",
	// The URL MCP clients connect to. It is published as the protected resource in the OAuth metadata.
	resourceMetadata: { resource: env.MCP_RESOURCE },
});
