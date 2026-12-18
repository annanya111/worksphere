// Supabase Edge Function (Deno) for WorkSphere Support Tickets,
// Platform Owner Authorization, and Server-Side Email Notifications.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.47.10";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const VALID_STATUSES = new Set([
  "open",
  "in_progress",
  "awaiting_response",
  "resolved",
  "closed",
]);

function isUuid(v: unknown): v is string {
  return typeof v === "string" && /^[0-9a-fA-F-]{36}$/.test(v);
}

async function sendOwnerNotificationEmail(params: {
  ticketId: string;
  ticketRef: string;
  category: string;
  priority: string;
  subject: string;
  companyName: string;
  currentPage: string;
  appUrl: string;
}): Promise<{ status: "sent" | "skipped" | "failed"; provider?: string; detail?: string }> {
  const recipient = (Deno.env.get("PLATFORM_OWNER_EMAIL") ?? "").trim();
  if (!recipient) {
    return { status: "skipped", detail: "PLATFORM_OWNER_EMAIL not configured." };
  }

  const resendKey = (Deno.env.get("RESEND_API_KEY") ?? "").trim();
  const brevoKey = (Deno.env.get("BREVO_API_KEY") ?? "").trim();
  const webhookUrl = (Deno.env.get("SUPPORT_EMAIL_WEBHOOK_URL") ?? "").trim();
  const fromEmail = (
    Deno.env.get("SUPPORT_FROM_EMAIL") ?? "WorkSphere Support <onboarding@resend.dev>"
  ).trim();

  const portalLink = `${params.appUrl.replace(/\/$/, "")}/developer/support?ticket=${params.ticketId}`;
  const emailSubject = `[WorkSphere Support] ${params.ticketRef} (${params.category}): ${params.subject}`;

  const safeHtml = `
    <div style="font-family: Inter, Arial, sans-serif; color: #24332B; max-width: 560px; margin: 0 auto; border: 1px solid #E3E7DC; border-radius: 12px; overflow: hidden;">
      <div style="background: #12372A; color: #FAF8EF; padding: 18px 24px;">
        <h2 style="margin: 0; font-size: 18px;">New WorkSphere Support Request</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #F4CF55;">Ticket ${escapeHtml(params.ticketRef)}</p>
      </div>
      <div style="padding: 20px 24px; background: #FFFFFF;">
        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <tr><td style="padding: 6px 0; color: #78847C; width: 130px;">Reference</td><td style="padding: 6px 0; font-weight: 600;">${escapeHtml(params.ticketRef)}</td></tr>
          <tr><td style="padding: 6px 0; color: #78847C;">Category</td><td style="padding: 6px 0;">${escapeHtml(params.category)}</td></tr>
          <tr><td style="padding: 6px 0; color: #78847C;">Priority</td><td style="padding: 6px 0; text-transform: capitalize;">${escapeHtml(params.priority)}</td></tr>
          <tr><td style="padding: 6px 0; color: #78847C;">Company</td><td style="padding: 6px 0;">${escapeHtml(params.companyName)}</td></tr>
          <tr><td style="padding: 6px 0; color: #78847C;">Subject</td><td style="padding: 6px 0; font-weight: 600;">${escapeHtml(params.subject)}</td></tr>
          <tr><td style="padding: 6px 0; color: #78847C;">Source Page</td><td style="padding: 6px 0;">${escapeHtml(params.currentPage || "/")}</td></tr>
        </table>
        <p style="margin: 16px 0 18px; font-size: 12px; color: #78847C;">
          Attachments and full conversation details stay encrypted inside WorkSphere. Open the Developer Support Portal to inspect and reply.
        </p>
        <a href="${escapeHtml(portalLink)}" style="display: inline-block; background: #12372A; color: #FAF8EF; text-decoration: none; padding: 10px 16px; border-radius: 8px; font-size: 13px; font-weight: 600;">
          Open Ticket in Developer Portal
        </a>
      </div>
    </div>
  `;

  const plainText = [
    `New WorkSphere Support Ticket: ${params.ticketRef}`,
    `Category: ${params.category}`,
    `Priority: ${params.priority}`,
    `Company: ${params.companyName}`,
    `Subject: ${params.subject}`,
    `Source Page: ${params.currentPage || "/"}`,
    `Open Portal: ${portalLink}`,
  ].join("\n");

  if (resendKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [recipient],
          subject: emailSubject,
          html: safeHtml,
          text: plainText,
        }),
      });
      if (!res.ok) {
        return { status: "failed", provider: "resend", detail: `HTTP ${res.status}` };
      }
      return { status: "sent", provider: "resend" };
    } catch (err) {
      return {
        status: "failed",
        provider: "resend",
        detail: err instanceof Error ? err.message : "Network error",
      };
    }
  }

  if (brevoKey) {
    try {
      const senderEmail = fromEmail.match(/<([^>]+)>/)?.[1] ?? fromEmail;
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": brevoKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sender: { name: "WorkSphere Support", email: senderEmail },
          to: [{ email: recipient }],
          subject: emailSubject,
          htmlContent: safeHtml,
          textContent: plainText,
        }),
      });
      if (!res.ok) {
        return { status: "failed", provider: "brevo", detail: `HTTP ${res.status}` };
      }
      return { status: "sent", provider: "brevo" };
    } catch (err) {
      return {
        status: "failed",
        provider: "brevo",
        detail: err instanceof Error ? err.message : "Network error",
      };
    }
  }

  if (webhookUrl) {
    try {
      const webhookSecret = (Deno.env.get("SUPPORT_EMAIL_WEBHOOK_SECRET") ?? "").trim();
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(webhookSecret ? { "x-support-webhook-secret": webhookSecret } : {}),
        },
        body: JSON.stringify({
          to: recipient,
          subject: emailSubject,
          ticketRef: params.ticketRef,
          category: params.category,
          priority: params.priority,
          companyName: params.companyName,
          portalLink,
        }),
      });
      if (!res.ok) return { status: "failed", provider: "webhook", detail: `HTTP ${res.status}` };
      return { status: "sent", provider: "webhook" };
    } catch (err) {
      return {
        status: "failed",
        provider: "webhook",
        detail: err instanceof Error ? err.message : "Network error",
      };
    }
  }

  return { status: "skipped", detail: "No server email provider configured." };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse({ error: "Missing Supabase server credentials." }, 503);
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return jsonResponse({ error: "Authentication token required." }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON payload." }, 400);
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });

  const {
    data: { user: caller },
    error: authError,
  } = await userClient.auth.getUser(token);

  if (authError || !caller) {
    return jsonResponse({ error: "Invalid or expired session." }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const checkPlatformOwner = async (): Promise<boolean> => {
    const { data: po } = await adminClient
      .from("platform_owners")
      .select("user_id, is_active")
      .eq("user_id", caller.id)
      .maybeSingle();
    if (!po || !po.is_active) return false;

    const allowlist = (Deno.env.get("PLATFORM_OWNER_ALLOWLIST") ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (allowlist.length > 0 && caller.email) {
      return allowlist.includes(caller.email.toLowerCase());
    }
    return true;
  };

  const action = body.action;

  if (action === "owner_whoami") {
    const isOwner = await checkPlatformOwner();
    return jsonResponse({ isPlatformOwner: isOwner, email: caller.email ?? null });
  }

  if (action === "notify_new_ticket") {
    if (!isUuid(body.ticketId)) return jsonResponse({ error: "Invalid ticketId." }, 400);
    const { data: ticket, error: tErr } = await adminClient
      .from("support_tickets")
      .select("id, ticket_ref, workspace_id, requester_id, category, priority, subject, current_page")
      .eq("id", body.ticketId)
      .single();

    if (tErr || !ticket) return jsonResponse({ error: "Support ticket not found." }, 404);
    if (ticket.requester_id !== caller.id) return jsonResponse({ error: "Forbidden." }, 403);

    const { data: ws } = await adminClient
      .from("workspaces")
      .select("name")
      .eq("id", ticket.workspace_id)
      .maybeSingle();

    const originHeader = req.headers.get("origin") ?? "";
    const appUrl = (
      Deno.env.get("APP_URL") || originHeader || "https://useworksphere.vercel.app"
    ).trim();

    const emailRes = await sendOwnerNotificationEmail({
      ticketId: ticket.id,
      ticketRef: ticket.ticket_ref,
      category: ticket.category,
      priority: ticket.priority,
      subject: ticket.subject,
      companyName: ws?.name ?? "Unknown Workspace",
      currentPage: ticket.current_page,
      appUrl,
    });

    await adminClient.from("support_ticket_audit_logs").insert({
      ticket_id: ticket.id,
      actor_id: caller.id,
      actor_role: "system",
      action:
        emailRes.status === "sent"
          ? "email_notification_dispatched"
          : emailRes.status === "skipped"
            ? "email_notification_skipped"
            : "email_notification_failed",
      metadata: {
        provider: emailRes.provider ?? "none",
        detail: emailRes.detail ?? "ok",
      },
    });

    return jsonResponse({ ok: true, emailStatus: emailRes.status });
  }

  const isOwner = await checkPlatformOwner();
  if (!isOwner) {
    return jsonResponse(
      { error: "Access restricted to authorized WorkSphere platform owners." },
      403
    );
  }

  if (action === "owner_list_tickets") {
    const { data: tickets, error: listErr } = await adminClient
      .from("support_tickets")
      .select("*")
      .order("created_at", { ascending: false });
    if (listErr) return jsonResponse({ error: listErr.message }, 400);

    const wsIds = Array.from(new Set((tickets ?? []).map((t) => t.workspace_id)));
    const userIds = Array.from(new Set((tickets ?? []).map((t) => t.requester_id)));
    const ticketIds = (tickets ?? []).map((t) => t.id);

    const [wsRes, profRes, repliesRes] = await Promise.all([
      wsIds.length > 0
        ? adminClient.from("workspaces").select("id, name").in("id", wsIds)
        : Promise.resolve({ data: [] }),
      userIds.length > 0
        ? adminClient
            .from("profiles")
            .select("id, full_name, email, avatar_url")
            .in("id", userIds)
        : Promise.resolve({ data: [] }),
      ticketIds.length > 0
        ? adminClient
            .from("support_ticket_replies")
            .select("id, ticket_id")
            .in("ticket_id", ticketIds)
        : Promise.resolve({ data: [] }),
    ]);

    const wsMap = new Map((wsRes.data ?? []).map((w) => [w.id, w.name]));
    const profMap = new Map((profRes.data ?? []).map((p) => [p.id, p]));
    const replyCountMap = new Map<string, number>();
    for (const r of repliesRes.data ?? []) {
      replyCountMap.set(r.ticket_id, (replyCountMap.get(r.ticket_id) ?? 0) + 1);
    }

    const enriched = (tickets ?? []).map((t) => ({
      ...t,
      company_name: wsMap.get(t.workspace_id) ?? "Workspace",
      requester: profMap.get(t.requester_id) ?? null,
      reply_count: replyCountMap.get(t.id) ?? 0,
    }));

    return jsonResponse({ tickets: enriched });
  }

  if (action === "owner_get_ticket_detail") {
    if (!isUuid(body.ticketId)) return jsonResponse({ error: "Invalid ticketId." }, 400);
    const { data: ticket, error: tErr } = await adminClient
      .from("support_tickets")
      .select("*")
      .eq("id", body.ticketId)
      .single();
    if (tErr || !ticket) return jsonResponse({ error: "Ticket not found." }, 404);

    const [wsRes, reqProfRes, repliesRes, notesRes, auditRes] = await Promise.all([
      adminClient.from("workspaces").select("id, name").eq("id", ticket.workspace_id).maybeSingle(),
      adminClient
        .from("profiles")
        .select("id, full_name, email, avatar_url, department, job_title")
        .eq("id", ticket.requester_id)
        .maybeSingle(),
      adminClient
        .from("support_ticket_replies")
        .select("*, author:profiles!support_ticket_replies_author_id_fkey(id, full_name, email)")
        .eq("ticket_id", ticket.id)
        .order("created_at", { ascending: true }),
      adminClient
        .from("support_ticket_internal_notes")
        .select("*, author:profiles!support_ticket_internal_notes_author_id_fkey(id, full_name, email)")
        .eq("ticket_id", ticket.id)
        .order("created_at", { ascending: false }),
      adminClient
        .from("support_ticket_audit_logs")
        .select("*")
        .eq("ticket_id", ticket.id)
        .order("created_at", { ascending: false })
        .limit(30),
    ]);

    let attachmentSignedUrl: string | null = null;
    if (ticket.attachment_path) {
      const { data: signed } = await adminClient.storage
        .from("support-attachments")
        .createSignedUrl(ticket.attachment_path, 120);
      attachmentSignedUrl = signed?.signedUrl ?? null;
    }

    return jsonResponse({
      ticket: {
        ...ticket,
        company_name: wsRes.data?.name ?? "Workspace",
        requester: reqProfRes.data ?? null,
      },
      replies: repliesRes.data ?? [],
      internalNotes: notesRes.data ?? [],
      auditLogs: auditRes.data ?? [],
      attachmentSignedUrl,
    });
  }

  if (action === "owner_reply") {
    if (!isUuid(body.ticketId)) return jsonResponse({ error: "Invalid ticketId." }, 400);
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (message.length < 1 || message.length > 4000) {
      return jsonResponse({ error: "Reply message must be 1–4000 characters." }, 400);
    }

    const { data: reply, error: rErr } = await adminClient
      .from("support_ticket_replies")
      .insert({
        ticket_id: body.ticketId,
        author_id: null,
        author_role: "developer",
        message,
      })
      .select()
      .single();
    if (rErr) return jsonResponse({ error: rErr.message }, 400);

    await adminClient.from("support_ticket_audit_logs").insert({
      ticket_id: body.ticketId,
      actor_id: caller.id,
      actor_role: "developer",
      action: "developer_replied",
      metadata: {},
    });

    if (typeof body.status === "string" && VALID_STATUSES.has(body.status)) {
      await adminClient
        .from("support_tickets")
        .update({ status: body.status })
        .eq("id", body.ticketId);
    }

    return jsonResponse({ ok: true, reply });
  }

  if (action === "owner_update_status") {
    if (!isUuid(body.ticketId)) return jsonResponse({ error: "Invalid ticketId." }, 400);
    if (typeof body.status !== "string" || !VALID_STATUSES.has(body.status)) {
      return jsonResponse({ error: "Invalid ticket status." }, 400);
    }

    const { data: updated, error: updErr } = await adminClient
      .from("support_tickets")
      .update({ status: body.status })
      .eq("id", body.ticketId)
      .select()
      .single();
    if (updErr || !updated) {
      return jsonResponse({ error: updErr?.message ?? "Update failed." }, 400);
    }
    return jsonResponse({ ok: true, ticket: updated });
  }

  if (action === "owner_add_internal_note") {
    if (!isUuid(body.ticketId)) return jsonResponse({ error: "Invalid ticketId." }, 400);
    const noteText = typeof body.note === "string" ? body.note.trim() : "";
    if (noteText.length < 1 || noteText.length > 4000) {
      return jsonResponse({ error: "Internal note must be 1–4000 characters." }, 400);
    }

    const { data: note, error: nErr } = await adminClient
      .from("support_ticket_internal_notes")
      .insert({
        ticket_id: body.ticketId,
        author_id: caller.id,
        note: noteText,
      })
      .select()
      .single();
    if (nErr || !note) return jsonResponse({ error: nErr?.message ?? "Note failed." }, 400);
    return jsonResponse({ ok: true, note });
  }

  return jsonResponse({ error: "Unsupported action." }, 400);
});
