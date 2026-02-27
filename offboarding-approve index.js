// Azure Function: GET /api/offboarding/approve?id=<issue>&stage=<stage>&action=<approve|reject>&t=<token>
// Verifies token, fires repository_dispatch event to GitHub.
import crypto from "node:crypto";
import fetch from "node-fetch";

function verifyToken(token, {issue, stage}) {
  const secret = process.env.APPROVAL_SIGNING_SECRET;
  const expected = crypto.createHmac("sha256", secret)
      .update(`${issue}|${stage}`)
      .digest("hex");
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}

export default async function (context, req) {
  try {
    const issue = parseInt(req.query.id, 10);
    const stage = (req.query.stage || "").toLowerCase();
    const action = (req.query.action || "").toLowerCase();
    const t = req.query.t;

    if (!issue || !["manager","finance","it","admin","hr-final"].includes(stage)) throw new Error("Bad params");
    if (!["approve","reject"].includes(action)) throw new Error("Bad action");
    if (!verifyToken(t, {issue, stage})) throw new Error("Invalid token");

    const { OWNER, REPO, GITHUB_APP_OR_PAT } = process.env;

    const res = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/dispatches`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${GITHUB_APP_OR_PAT}`,
        "Accept": "application/vnd.github+json",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        event_type: `offboarding.${action}`,
        client_payload: { issue_number: issue, stage }
      })
    });

    if (!res.ok) throw new Error(`Dispatch failed: ${await res.text()}`);

    context.res = {
      status: 200,
      headers: { "Content-Type": "text/html" },
      body: `<html><body style="font-family:Segoe UI,Arial">Thank you. Your ${stage} ${action} has been recorded for ticket #${issue}.</body></html>`
    };
  } catch (err) {
    context.res = { status: 400, body: `Error: ${err.message}` };
  }
}