import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const notifyNewTicketSchema = z.object({
  action: z.literal("notify_new_ticket"),
  ticketId: z.string().uuid(),
});

const ownerWhoamiSchema = z.object({
  action: z.literal("owner_whoami"),
});

const ownerListSchema = z.object({
  action: z.literal("owner_list_tickets"),
});

const ownerDetailSchema = z.object({
  action: z.literal("owner_get_ticket_detail"),
  ticketId: z.string().uuid(),
});

const ownerReplySchema = z.object({
  action: z.literal("owner_reply"),
  ticketId: z.string().uuid(),
  message: z.string().trim().min(1).max(4000),
  status: z
    .enum(["open", "in_progress", "awaiting_response", "resolved", "closed"])
    .optional(),
});

const ownerStatusSchema = z.object({
  action: z.literal("owner_update_status"),
  ticketId: z.string().uuid(),
  status: z.enum(["open", "in_progress", "awaiting_response", "resolved", "closed"]),
});

const ownerNoteSchema = z.object({
  action: z.literal("owner_add_internal_note"),
  ticketId: z.string().uuid(),
  note: z.string().trim().min(1).max(4000),
});

const payloadSchema = z.discriminatedUnion("action", [
  notifyNewTicketSchema,
  ownerWhoamiSchema,
  ownerListSchema,
  ownerDetailSchema,
  ownerReplySchema,
  ownerStatusSchema,
  ownerNoteSchema,
]);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface EmailDispatchResult {
  status: "sent" | "skipped" | "failed";
  provider?: string;
  detail?: string;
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
}): Promise<EmailDispatchResult> {
  const recipient = (process.env.PLATFORM_OWNER_EMAIL ?? "").trim();
  if (!recipient) {
    return { status: "skipped", detail: "PLATFORM_OWNER_EMAIL not configured." };
  }

  const resendKey = (process.env.RESEND_API_KEY ?? "").trim();
  const brevoKey = (process.env.BREVO_API_KEY ?? "").trim();
  const webhookUrl = (process.env.SUPPORT_EMAIL_WEBHOOK_URL ?? "").trim();
  const fromEmail = (
    process.env.SUPPORT_FROM_EMAIL ?? "WorkSphere Support <onboarding@resend.dev>"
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
        const errBody = await res.text().catch(() => "");
        return {
          status: "failed",
          provider: "resend",
          detail: `HTTP ${res.status}: ${errBody.slice(0, 160)}`,
        };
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
        const errBody = await res.text().catch(() => "");
        return {
          status: "failed",
          provider: "brevo",
          detail: `HTTP ${res.status}: ${errBody.slice(0, 160)}`,
        };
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
      const webhookSecret = (process.env.SUPPORT_EMAIL_WEBHOOK_SECRET ?? "").trim();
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
      if (!res.ok) {
        return { status: "failed", provider: "webhook", detail: `HTTP ${res.status}` };
      }
      return { status: "sent", provider: "webhook" };
    } catch (err) {
      return {
        status: "failed",
        provider: "webhook",
        detail: err instanceof Error ? err.message : "Network error",
      };
    }
  }

  return {
    status: "skipped",
    detail: "No server email provider configured (set RESEND_API_KEY, BREVO_API_KEY, or SUPPORT_EMAIL_WEBHOOK_URL).",
  };
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204 });
}

export async function POST(req: Request): Promise<Response> {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseAnonKey =
    process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return Response.json(
      { error: "Server-side Supabase credentials are not configured." },
      { status: 503 }
    );
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return Response.json({ error: "Authentication token required." }, { status: 401 });
  }

  let parsed: z.infer<typeof payloadSchema>;
  try {
    parsed = payloadSchema.parse(await req.json());
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Invalid support request payload." },
      { status: 400 }
    );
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
    return Response.json({ error: "Invalid or expired session." }, { status: 401 });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const checkPlatformOwner = async (): Promise<boolean> => {
    const { data: po } = await adminClient
      .from("platform_owners")
      .select("user_id, email, is_active")
      .eq("user_id", caller.id)
      .maybeSingle();

    if (!po || !po.is_active) return false;

    const allowlist = (process.env.PLATFORM_OWNER_ALLOWLIST ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (allowlist.length > 0 && caller.email) {
      return allowlist.includes(caller.email.toLowerCase());
    }
    return true;
  };

  if (parsed.action === "owner_whoami") {
    const isOwner = await checkPlatformOwner();
    return Response.json({
      isPlatformOwner: isOwner,
      email: caller.email ?? null,
    });
  }

  if (parsed.action === "notify_new_ticket") {
    const { data: ticket, error: ticketErr } = await adminClient
      .from("support_tickets")
      .select("id, ticket_ref, workspace_id, requester_id, category, priority, subject, current_page")
      .eq("id", parsed.ticketId)
      .single();

    if (ticketErr || !ticket) {
      return Response.json({ error: "Support ticket not found." }, { status: 404 });
    }

    if (ticket.requester_id !== caller.id) {
      return Response.json({ error: "Forbidden for this ticket." }, { status: 403 });
    }

    const { data: ws } = await adminClient
      .from("workspaces")
      .select("name")
      .eq("id", ticket.workspace_id)
      .maybeSingle();

    const originHeader = req.headers.get("origin") ?? "";
    const appUrl =
      (process.env.APP_URL || process.env.VITE_APP_URL || originHeader || "https://useworksphere.vercel.app").trim();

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

    return Response.json({ ok: true, emailStatus: emailRes.status });
  }

  // All remaining actions require verified active Platform Owner identity
  const isOwner = await checkPlatformOwner();
  if (!isOwner) {
    return Response.json(
      { error: "Access restricted to authorized WorkSphere platform owners." },
      { status: 403 }
    );
  }

  if (parsed.action === "owner_list_tickets") {
    const { data: tickets, error: listErr } = await adminClient
      .from("support_tickets")
      .select("*")
      .order("created_at", { ascending: false });

    if (listErr) {
      return Response.json({ error: listErr.message }, { status: 400 });
    }

    const wsIds = Array.from(new Set((tickets ?? []).map((t) => t.workspace_id)));
    const userIds = Array.from(new Set((tickets ?? []).map((t) => t.requester_id)));
    const ticketIds = (tickets ?? []).map((t) => t.id);

    const [wsRes, profRes, repliesRes] = await Promise.all([
      wsIds.length > 0
        ? adminClient.from("workspaces").select("id, name").in("id", wsIds)
        : Promise.resolve({ data: [], error: null }),
      userIds.length > 0
        ? adminClient
            .from("profiles")
            .select("id, full_name, email, avatar_url")
            .in("id", userIds)
        : Promise.resolve({ data: [], error: null }),
      ticketIds.length > 0
        ? adminClient
            .from("support_ticket_replies")
            .select("id, ticket_id")
            .in("ticket_id", ticketIds)
        : Promise.resolve({ data: [], error: null }),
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

    return Response.json({ tickets: enriched });
  }

  if (parsed.action === "owner_get_ticket_detail") {
    const { data: ticket, error: tErr } = await adminClient
      .from("support_tickets")
      .select("*")
      .eq("id", parsed.ticketId)
      .single();

    if (tErr || !ticket) {
      return Response.json({ error: "Support ticket not found." }, { status: 404 });
    }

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

    return Response.json({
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

  if (parsed.action === "owner_reply") {
    const { data: ticket, error: tErr } = await adminClient
      .from("support_tickets")
      .select("id, ticket_ref, workspace_id, requester_id, subject, status")
      .eq("id", parsed.ticketId)
      .single();

    if (tErr || !ticket) {
      return Response.json({ error: "Support ticket not found." }, { status: 404 });
    }

    const { data: reply, error: rErr } = await adminClient
      .from("support_ticket_replies")
      .insert({
        ticket_id: ticket.id,
        author_id: null,
        author_role: "developer",
        message: parsed.message,
      })
      .select()
      .single();

    if (rErr) {
      return Response.json({ error: rErr.message }, { status: 400 });
    }

    await adminClient.from("support_ticket_audit_logs").insert({
      ticket_id: ticket.id,
      actor_id: caller.id,
      actor_role: "developer",
      action: "developer_replied",
      metadata: { ticket_ref: ticket.ticket_ref },
    });

    if (parsed.status && parsed.status !== ticket.status) {
      await adminClient
        .from("support_tickets")
        .update({ status: parsed.status })
        .eq("id", ticket.id);
    }

    return Response.json({ ok: true, reply });
  }

  if (parsed.action === "owner_update_status") {
    const { data: updated, error: updErr } = await adminClient
      .from("support_tickets")
      .update({ status: parsed.status })
      .eq("id", parsed.ticketId)
      .select()
      .single();

    if (updErr || !updated) {
      return Response.json(
        { error: updErr?.message ?? "Could not update status." },
        { status: 400 }
      );
    }

    return Response.json({ ok: true, ticket: updated });
  }

  if (parsed.action === "owner_add_internal_note") {
    const { data: note, error: nErr } = await adminClient
      .from("support_ticket_internal_notes")
      .insert({
        ticket_id: parsed.ticketId,
        author_id: caller.id,
        note: parsed.note,
      })
      .select()
      .single();

    if (nErr || !note) {
      return Response.json(
        { error: nErr?.message ?? "Could not add internal note." },
        { status: 400 }
      );
    }

    return Response.json({ ok: true, note });
  }

  return Response.json({ error: "Unsupported action." }, { status: 400 });
}
