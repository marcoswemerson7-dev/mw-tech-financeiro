import { Account, Client } from "node-appwrite";

type VercelRequest = {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
};

type VercelResponse = {
  status: (code: number) => VercelResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
};

type GithubRepo = {
  name: string;
  full_name: string;
  description: string | null;
  private: boolean;
  archived: boolean;
  fork: boolean;
  html_url: string;
  clone_url: string;
  homepage: string | null;
  language: string | null;
  default_branch: string;
  pushed_at: string;
  updated_at: string;
  open_issues_count: number;
  size: number;
  owner: { login: string };
};

const GITHUB_API = "https://api.github.com";

async function requireMwSession(req: VercelRequest) {
  const raw = Array.isArray(req.headers.authorization) ? req.headers.authorization[0] : req.headers.authorization;
  const jwt = String(raw || "").replace(/^Bearer\s+/i, "").trim();
  if (!jwt) throw new Error("missing_session");
  const endpoint = process.env.APPWRITE_ENDPOINT || "https://cloud.appwrite.io/v1";
  const projectId = process.env.APPWRITE_PROJECT_ID || process.env.VITE_APPWRITE_PROJECT_ID || "6a9194e0002bdfa75d97";
  const client = new Client().setEndpoint(endpoint).setProject(projectId).setJWT(jwt);
  const user = await new Account(client).get();
  if (!user?.$id) throw new Error("invalid_session");
}

async function github<T>(path: string, token: string): Promise<T> {
  const response = await fetch(`${GITHUB_API}${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "mw-tech-control",
    },
  });
  if (!response.ok) throw new Error(`github_${response.status}`);
  return response.json() as Promise<T>;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "GET") { res.status(405).json({ error: "Método não permitido." }); return; }

  try { await requireMwSession(req); }
  catch { res.status(401).json({ error: "Sessão inválida. Entre novamente no MW TECH Control." }); return; }

  const token = process.env.GITHUB_TOKEN || process.env.GITHUB_PAT;
  if (!token) {
    res.status(200).json({ configured: false, repos: [], generatedAt: new Date().toISOString() });
    return;
  }

  try {
    const repos = await github<GithubRepo[]>("/user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator,organization_member", token);
    const active = repos.filter((repo) => !repo.archived);
    const commits = await Promise.all(active.map(async (repo) => {
      try {
        const list = await github<Array<{ sha: string; html_url: string; commit: { message: string; author: { name: string; date: string } | null } }>>(
          `/repos/${repo.full_name}/commits?per_page=1&sha=${encodeURIComponent(repo.default_branch)}`, token);
        const last = list[0];
        return last ? {
          sha: last.sha.slice(0, 7),
          url: last.html_url,
          message: last.commit.message.split("\n")[0].slice(0, 140),
          author: last.commit.author?.name || "",
          date: last.commit.author?.date || "",
        } : null;
      } catch {
        return null;
      }
    }));

    res.status(200).json({
      configured: true,
      generatedAt: new Date().toISOString(),
      repos: active.map((repo, index) => ({
        name: repo.name,
        fullName: repo.full_name,
        owner: repo.owner.login,
        description: repo.description,
        private: repo.private,
        fork: repo.fork,
        url: repo.html_url,
        cloneUrl: repo.clone_url,
        homepage: repo.homepage || null,
        language: repo.language,
        defaultBranch: repo.default_branch,
        pushedAt: repo.pushed_at,
        openIssues: repo.open_issues_count,
        sizeKb: repo.size,
        lastCommit: commits[index],
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    res.status(502).json({
      configured: true,
      error: message === "github_401" ? "O token do GitHub é inválido ou expirou." : "Não foi possível consultar o GitHub agora.",
    });
  }
}
