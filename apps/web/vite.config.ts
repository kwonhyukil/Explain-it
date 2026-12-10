import { defineConfig, loadEnv, type ProxyOptions } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const apiTarget = env.API_PROXY_TARGET || "http://127.0.0.1:8000";
  const buildApiProxy = (): Record<string, ProxyOptions> => ({
    "/api": {
      target: apiTarget,
      changeOrigin: true,
      configure: (proxy) => {
        (proxy as unknown as {
          on: (
            event: "error",
            cb: (
              err: Error,
              req: { url?: string; method?: string },
              res: {
                headersSent?: boolean;
                writeHead?: (code: number, headers: Record<string, string>) => void;
                end?: (body: string) => void;
              },
            ) => void,
          ) => void;
        }).on("error", (_err, req, res) => {
          // Only gracefully resolve the read-only local status health probe when FastAPI is offline.
          // Evaluation/indexing/contract endpoints intentionally remain fail-closed.
          if (
            req.method === "GET" &&
            req.url?.startsWith("/api/v1/local/status") &&
            !res.headersSent &&
            typeof res.writeHead === "function" &&
            typeof res.end === "function"
          ) {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                ollama: {
                  available: false,
                  base_url: "http://127.0.0.1:11434",
                  ollama_no_cloud_configured: true,
                  installed_models: [],
                  running_models: [],
                  error_code: "LOCAL_API_UNREACHABLE",
                  error_message: "로컬 백엔드 서버(127.0.0.1:8000)에 연결할 수 없습니다.",
                },
                reranker: {
                  enabled: false,
                  available: false,
                  model_name: "",
                  device: "cpu",
                  local_files_only: true,
                },
                indexed_documents: 0,
                total_documents: 0,
                concurrency_limit: 1,
              }),
            );
          }
        });
      },
    },
  });

  return {
    plugins: [react(), tailwindcss()],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: "curated-content",
                test: /[\\/]src[\\/]data[\\/](expandedContent|termGlossary|reviewQuestions|fixtures)\.ts$/,
              },
              {
                name: "vendor-react",
                test: /[\\/]node_modules[\\/](react|react-dom|react-router|@tanstack)[\\/]/,
              },
            ],
          },
        },
      },
    },
    server: {
      proxy: buildApiProxy(),
    },
    preview: {
      proxy: buildApiProxy(),
    },
  };
});
