// SpaceTech Radar scheduler (Cloudflare Worker, cron triggers).
// GitHub's own `schedule:` runs are often delayed or skipped, so this Worker asks GitHub to run the
// feed workflows on time. Cron triggers (UTC): "17 * * * *" → official news,
// "43 */2 * * *" → annual statistics + recent/upcoming launches.
// Secret GITHUB_TOKEN: fine-grained token limited to spacetech-radar-feed, "Actions: read and write".
const REPO = "shen18825341693-ops/spacetech-radar-feed";
const JOBS = { "17 * * * *": ["official-news.yml"], "43 */2 * * *": ["year-stats.yml"] };

async function dispatch(workflow, token) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "spacetech-radar-scheduler",
    },
    body: JSON.stringify({ ref: "main" }),
  });
  const ok = r.status === 204;
  console.log(JSON.stringify({ workflow, status: r.status, ok, body: ok ? "" : (await r.text()).slice(0, 300) }));
  return ok;
}

export default {
  async scheduled(event, env, ctx) {
    if (!env.GITHUB_TOKEN) return console.log("GITHUB_TOKEN secret is missing");
    for (const workflow of JOBS[event.cron] ?? []) ctx.waitUntil(dispatch(workflow, env.GITHUB_TOKEN));
  },
  async fetch() {
    return new Response("SpaceTech Radar scheduler: triggers the feed updates on a cron schedule.\n", {
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  },
};
