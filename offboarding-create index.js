// Azure Function: HTTP trigger
// Env: GITHUB_APP_OR_PAT, REPO, OWNER
// Optionally: HR_ALLOWED_EMAILS (comma-separated) to restrict who can create

import crypto from "node:crypto";
import fetch from "node-fetch";

export default async function (context, req) {
  try {
    const { type, status, request } = req.body || {};
    if (type !== "offboarding") throw new Error("Invalid type");
    // Basic server-side validation
    const required = ["employeeName","employeeId","department","jobTitle","lastWorkingDay","reason","lineManager"];
    for (const k of required) if (!request?.[k]) throw new Error(`Missing: ${k}`);

    const { OWNER, REPO, GITHUB_APP_OR_PAT, APPROVAL_BASE_URL } = process.env;
    const title = `[Offboarding] ${request.employeeName} (${request.employeeId})`;
    const body = [
      `### Employee Offboarding`,
      `**Employee:** ${request.employeeName} (${request.employeeId})`,
      `**Dept/Title:** ${request.department} / ${request.jobTitle}`,
      `**Last Working Day:** ${request.lastWorkingDay}`,
      `**Reason:** ${request.reason}`,
      `**Line Manager:** ${request.lineManager}`,
      `**Assets:** ${request.assets || "-"}`,
      `**HR Comments:** ${request.comments || "-"}`,
      ``,
      `Labels control workflow.`
    ].join("\n");

    // Create Issue
    const issueRes = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/issues`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${GITHUB_APP_OR_PAT}`,
        "Accept": "application/vnd.github+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title,
        body,
        labels: ["type: offboarding", status, "status: Pending Line Manager Approval"]
      })
    });

    if (!issueRes.ok) throw new Error(`GitHub issue create failed: ${await issueRes.text()}`);
    const issue = await issueRes.json();

    // Trigger router workflow to send LM approval email
    await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/dispatches`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${GITHUB_APP_OR_PAT}`,
        "Accept": "application/vnd.github+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        event_type: "offboarding.created",
        client_payload: { issue_number: issue.number, stage: "manager" }
      })
    });

    context.res = {
      status: 200,
      body: { ok: true, issueNumber: issue.number }
    };
  } catch (err) {
    context.res = { status: 400, body: { ok: false, error: err.message } };
  }
}