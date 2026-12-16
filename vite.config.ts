import path from "path";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

function localAdminEmployeesDevPlugin(): Plugin {
  return {
    name: "worksphere-local-admin-employees-api",
    configureServer(server) {
      const env = loadEnv("development", process.cwd(), "");
      for (const [k, v] of Object.entries(env)) {
        if (!process.env[k] && v) {
          process.env[k] = v;
        }
      }

      server.middlewares.use("/api/admin-employees", async (req, res, next) => {
        if (req.method !== "POST") {
          return next();
        }
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const rawBody = Buffer.concat(chunks).toString("utf8");
          const mod = await server.ssrLoadModule("/api/admin-employees.ts");
          const handler = (mod.POST ?? mod.default) as (r: Request) => Promise<Response>;

          const webHeaders = new Headers();
          if (req.headers["content-type"]) {
            webHeaders.set("content-type", String(req.headers["content-type"]));
          }
          if (req.headers.authorization) {
            webHeaders.set("authorization", String(req.headers.authorization));
          }

          const webReq = new Request("http://localhost/api/admin-employees", {
            method: "POST",
            headers: webHeaders,
            body: rawBody,
          });
          const webRes = await handler(webReq);
          res.statusCode = webRes.status;
          webRes.headers.forEach((value, key) => {
            res.setHeader(key, value);
          });
          res.end(await webRes.text());
        } catch (err) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : "Local API handler failed.",
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localAdminEmployeesDevPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ["react", "react-dom", "react-router-dom"],
          supabase: ["@supabase/supabase-js"],
          charts: ["recharts"],
          dnd: ["@dnd-kit/core", "@dnd-kit/sortable", "@dnd-kit/utilities"],
        },
      },
    },
  },
});
