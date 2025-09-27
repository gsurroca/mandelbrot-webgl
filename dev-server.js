#!/usr/bin/env node

import { spawn } from "child_process";

console.log("🚀 Starting Mandelbrot WebGL development server...");

// Start TypeScript compiler in watch mode
const tscWatch = spawn("npx", ["tsc", "--watch"], {
  stdio: "inherit",
  shell: true,
});

// Wait a bit for initial compilation
setTimeout(() => {
  console.log("📦 TypeScript compiler watching for changes...");

  // Start HTTP server
  const server = spawn("python", ["-m", "http.server", "8080"], {
    stdio: "inherit",
    shell: true,
  });

  console.log("🌐 Server running at http://localhost:8080");
  console.log(
    "💡 Edit TypeScript files and they will be compiled automatically!"
  );
  console.log("🔄 Refresh browser to see changes");

  // Handle cleanup
  process.on("SIGINT", () => {
    console.log("\n🛑 Shutting down development server...");
    tscWatch.kill();
    server.kill();
    process.exit(0);
  });

  server.on("error", (err) => {
    console.error("❌ Server error:", err.message);
    if (err.code === "ENOENT") {
      console.log("💡 Try: npm run serve (requires Python)");
    }
  });
}, 2000);

tscWatch.on("error", (err) => {
  console.error("❌ TypeScript compiler error:", err.message);
});
