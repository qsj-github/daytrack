"""Helper to apply RAG security fix edits in the worktree directory."""
import os

WORKTREE = r"F:\demo\project\worktree-feat-rag"


def edit_file(path, old, new, count=None):
    with open(path, "r", encoding="utf-8") as f:
        content = f.read()
    if old not in content:
        raise SystemExit(f"ERROR: pattern not found in {path}:\n{old!r}")
    occurrences = content.count(old)
    if count is None:
        content = content.replace(old, new)
    else:
        content = content.replace(old, new, count)
    with open(path, "w", encoding="utf-8") as f:
        f.write(content)
    print(f"Edited {path} ({occurrences} occurrence(s) replaced)")


# --- Step 2: register rag_proxy in main.py ---
main_py = os.path.join(WORKTREE, "backend_main", "main.py")
edit_file(
    main_py,
    "from routers import auth, admin, sync",
    "from routers import auth, admin, sync, rag_proxy",
)
edit_file(
    main_py,
    "app.include_router(sync.router)",
    "app.include_router(sync.router)\nfrom routers import rag_proxy\napp.include_router(rag_proxy.router)",
)
print("--- main.py updated ---")

# --- Step 3: ensure httpx in requirements.txt ---
req_path = os.path.join(WORKTREE, "backend_main", "requirements.txt")
with open(req_path, "r", encoding="utf-8") as f:
    req_content = f.read()
if "httpx" in req_content:
    print("httpx already present in requirements.txt")
else:
    if not req_content.endswith("\n"):
        req_content += "\n"
    req_content += "httpx>=0.24.0\n"
    with open(req_path, "w", encoding="utf-8") as f:
        f.write(req_content)
    print("Added httpx>=0.24.0 to requirements.txt")
print("--- requirements.txt updated ---")

# --- Step 4: modify ragService.ts ---
rag_service_path = os.path.join(WORKTREE, "src", "services", "rag", "ragService.ts")

# 4a. Remove RAG_API_KEY block (lines 12-15)
edit_file(
    rag_service_path,
    """const RAG_API_KEY = import.meta.env.VITE_RAG_API_KEY;
if (!RAG_API_KEY && import.meta.env.DEV) {
  console.warn('[RAG] VITE_RAG_API_KEY not configured. RAG features may not work.');
}

""",
    "",
)

# 4b. Change baseUrl to main backend
edit_file(
    rag_service_path,
    "  baseUrl: import.meta.env.VITE_RAG_API_URL || 'http://localhost:8000',",
    "  baseUrl: import.meta.env.VITE_API_URL || 'http://localhost:3001',",
)

# 4c. Replace header construction
edit_file(
    rag_service_path,
    """      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${RAG_API_KEY}`,
        ...(init.headers as Record<string, string>),
      };""",
    """      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(init.headers as Record<string, string>),
      };
      // 通过主后端 JWT 认证，不需要 RAG API Key
      const token = typeof localStorage !== 'undefined' ? (() => {
        try {
          const stored = localStorage.getItem('daytrack-auth');
          return stored ? JSON.parse(stored).state?.token : null;
        } catch { return null; }
      })() : null;
      if (token) headers['Authorization'] = `Bearer ${token}`;""",
)
print("--- ragService.ts updated ---")

# --- Step 5: create/update .env.example ---
env_example_path = os.path.join(WORKTREE, "backend_main", ".env.example")
env_lines = []
env_lines.append("# DayTrack main backend environment variables")
env_lines.append("# Copy this file to .env and adjust values as needed.")
env_lines.append("")
env_lines.append("# Comma-separated list of allowed CORS origins")
env_lines.append("CORS_ORIGINS=http://localhost:5173,http://localhost:3000")
env_lines.append("")
env_lines.append("# RAG backend proxy configuration")
env_lines.append("RAG_BACKEND_URL=http://localhost:8000")
env_lines.append("# Strong random key shared with the RAG backend (RAG_API_KEY)")
env_lines.append("RAG_API_KEY=<set-a-strong-random-key>")
env_lines.append("")
env_content = "\n".join(env_lines)
with open(env_example_path, "w", encoding="utf-8") as f:
    f.write(env_content)
print(f"Created: {env_example_path}")
print("--- .env.example created ---")

print("\nAll edits applied successfully.")
