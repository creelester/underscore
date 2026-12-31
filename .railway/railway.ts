import { defineRailway, github, project, service } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "server";
export default defineRailway(() => {
  const server = service("server", {
    source: github("creelester/underscore", { branch: "main" }),
    build: { buildCommand: "bun install && bun run --filter server prisma:generate && bun run --filter app build:web", buildEnvironment: "V3", builder: "NIXPACKS" },
    start: "NODE_ENV=production bun run --filter server start",
    healthcheck: "/health",
    healthcheckTimeout: 30,
    preDeploy: "bun run --filter server prisma:migrate:deploy",
    replicas: { "sfo": 1 },
    domains: [{ domain: "under-score.app", port: 3000 }],
  });

  return project("Under Score", {
    variables: { managed: false },
    resources: [server],
  });
});
