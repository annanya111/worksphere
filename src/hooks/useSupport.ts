import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import {
  sanitizeAttachmentFilename,
  sanitizeSupportPagePath,
} from "@/lib/validators/support";
import type {
  DeveloperSupportTicketSummary,
  SupportCategory,
  SupportPriority,
  SupportStatus,
  SupportTicket,
  SupportTicketAuditLog,
  SupportTicketInternalNote,
  SupportTicketReply,
} from "@/types/database";

const SUPPORT_BUCKET = "support-attachments";

async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error("Your session has expired. Please sign in again.");
  }
  return token;
}

export async function callSupportEndpoint<T = Record<string, unknown>>(
  payload: Record<string, unknown>,
  overrideToken?: string
): Promise<T> {
  const token = overrideToken ?? (await getAccessToken());

  const send = (url: string, headers: Record<string, string>) =>
    fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

  let res = await send("/api/support-tickets", {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  });

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

  if (
    (res.status === 404 || res.status === 405 || res.status === 503) &&
    supabaseUrl &&
    supabaseAnonKey
  ) {
    res = await send(
      `${supabaseUrl.replace(/\/$/, "")}/functions/v1/support-tickets`,
      {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        apikey: supabaseAnonKey,
      }
    );
  }

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      typeof data.error === "string"
        ? data.error
        : `Support service request failed (${res.status}).`
    );
  }

  return data as T;
}

export async function getSupportAttachmentSignedUrl(
  attachmentPath: string
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(SUPPORT_BUCKET)
    .createSignedUrl(attachmentPath, 120);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message ?? "Could not generate signed attachment link.");
  }
  return data.signedUrl;
}

export function useMySupportTickets() {
  const { user, activeWorkspace } = useAuth();
  const activeWorkspaceId = activeWorkspace?.id ?? null;
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!user?.id) return;

    const channel = supabase
      .channel(`my-support-tickets-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "support_tickets",
          filter: `requester_id=eq.${user.id}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["my-support-tickets"] });
          queryClient.invalidateQueries({ queryKey: ["support-ticket-detail"] });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "support_ticket_replies",
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["my-support-tickets"] });
          queryClient.invalidateQueries({ queryKey: ["support-ticket-detail"] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, queryClient]);

  return useQuery({
    queryKey: ["my-support-tickets", user?.id, activeWorkspaceId],
    enabled: !!user?.id,
    queryFn: async (): Promise<SupportTicket[]> => {
      const { data, error } = await supabase
        .from("support_tickets")
        .select("*")
        .eq("requester_id", user!.id)
        .order("updated_at", { ascending: false });

      if (error) throw error;
      return (data ?? []) as SupportTicket[];
    },
  });
}

export function useSupportTicketDetail(ticketId: string | null) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["support-ticket-detail", ticketId, user?.id],
    enabled: !!user?.id && !!ticketId,
    queryFn: async (): Promise<{
      ticket: SupportTicket;
      replies: SupportTicketReply[];
    }> => {
      const [{ data: ticket, error: tErr }, { data: replies, error: rErr }] =
        await Promise.all([
          supabase
            .from("support_tickets")
            .select("*")
            .eq("id", ticketId!)
            .single(),
          supabase
            .from("support_ticket_replies")
            .select(
              "id, ticket_id, author_role, message, created_at"
            )
            .eq("ticket_id", ticketId!)
            .order("created_at", { ascending: true }),
        ]);

      if (tErr || !ticket) throw tErr ?? new Error("Support ticket not found.");
      if (rErr) throw rErr;

      return {
        ticket: ticket as SupportTicket,
        replies: (replies ?? []) as SupportTicketReply[],
      };
    },
  });
}

export function useSubmitSupportTicket() {
  const { user, activeWorkspace } = useAuth();
  const activeWorkspaceId = activeWorkspace?.id ?? null;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      category: SupportCategory;
      subject: string;
      description: string;
      priority: SupportPriority;
      currentPage: string;
      attachment?: File | null;
    }): Promise<{
      ticket: SupportTicket;
      attachmentWarning?: string;
    }> => {
      if (!user?.id || !activeWorkspaceId) {
        throw new Error("You must belong to an active workspace to submit a request.");
      }

      const cleanPage = sanitizeSupportPagePath(input.currentPage);
      const placeholderRef = `WS-TMP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

      const { data: inserted, error: insertErr } = await supabase
        .from("support_tickets")
        .insert({
          ticket_ref: placeholderRef,
          workspace_id: activeWorkspaceId,
          requester_id: user.id,
          category: input.category,
          subject: input.subject.trim(),
          description: input.description.trim(),
          priority: input.priority,
          current_page: cleanPage,
        })
        .select("*")
        .single();

      if (insertErr || !inserted) {
        throw new Error(insertErr?.message ?? "Failed to submit support request.");
      }

      let finalTicket = inserted as SupportTicket;
      let attachmentWarning: string | undefined;

      if (input.attachment) {
        const safeName = sanitizeAttachmentFilename(input.attachment.name);
        const storagePath = `${activeWorkspaceId}/${user.id}/${finalTicket.id}/${safeName}`;

        const { error: uploadErr } = await supabase.storage
          .from(SUPPORT_BUCKET)
          .upload(storagePath, input.attachment, {
            cacheControl: "3600",
            upsert: false,
            contentType: input.attachment.type,
          });

        if (uploadErr) {
          attachmentWarning = `Your ticket was created, but the screenshot upload failed: ${uploadErr.message}`;
        } else {
          const { data: attachedTicket, error: rpcErr } = await supabase.rpc(
            "attach_support_ticket_screenshot",
            {
              p_ticket_id: finalTicket.id,
              p_attachment_path: storagePath,
              p_attachment_name: input.attachment.name,
              p_attachment_type: input.attachment.type,
              p_attachment_size: input.attachment.size,
            }
          );

          if (rpcErr || !attachedTicket) {
            await supabase.storage.from(SUPPORT_BUCKET).remove([storagePath]);
            attachmentWarning = `Your ticket was created, but linking the screenshot failed: ${
              rpcErr?.message ?? "Unknown error"
            }`;
          } else {
            finalTicket = attachedTicket as SupportTicket;
          }
        }
      }

      // Fire-and-await non-blocking server notification email to platform owner
      try {
        await callSupportEndpoint({
          action: "notify_new_ticket",
          ticketId: finalTicket.id,
        });
      } catch {
        // Never fail ticket creation if SMTP/email edge function isn't reachable yet
      }

      return { ticket: finalTicket, attachmentWarning };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-support-tickets"] });
      queryClient.invalidateQueries({ queryKey: ["owner-support-tickets"] });
    },
  });
}

export function useUserSupportReply() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { ticketId: string; message: string }) => {
      if (!user?.id) throw new Error("Not authenticated.");

      const { data, error } = await supabase
        .from("support_ticket_replies")
        .insert({
          ticket_id: input.ticketId,
          author_id: user.id,
          author_role: "user",
          message: input.message.trim(),
        })
        .select("*")
        .single();

      if (error) throw new Error(error.message);
      return data as SupportTicketReply;
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["my-support-tickets"] });
      queryClient.invalidateQueries({
        queryKey: ["support-ticket-detail", vars.ticketId],
      });
      queryClient.invalidateQueries({ queryKey: ["owner-support-tickets"] });
      queryClient.invalidateQueries({
        queryKey: ["owner-support-ticket-detail", vars.ticketId],
      });
    },
  });
}

// ============================================================================
// Platform Owner Portal Hooks (/developer/support)
// ============================================================================

export function useOwnerWhoami(enabled: boolean) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["owner-whoami", user?.id],
    enabled: enabled && !!user?.id,
    retry: false,
    queryFn: async (): Promise<{
      isPlatformOwner: boolean;
      email: string | null;
    }> => {
      try {
        return await callSupportEndpoint<{
          isPlatformOwner: boolean;
          email: string | null;
        }>({ action: "owner_whoami" });
      } catch {
        // Fallback direct RLS self-check if /api & Edge Function are unavailable locally
        const { data, error } = await supabase
          .from("platform_owners")
          .select("user_id, email, is_active")
          .eq("user_id", user!.id)
          .eq("is_active", true)
          .maybeSingle();

        if (error || !data) {
          return { isPlatformOwner: false, email: user?.email ?? null };
        }
        return { isPlatformOwner: true, email: data.email };
      }
    },
  });
}

export function useOwnerTickets(isOwner: boolean) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isOwner) return;

    const channel = supabase
      .channel("developer-support-portal-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "support_tickets" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["owner-support-tickets"] });
          queryClient.invalidateQueries({
            queryKey: ["owner-support-ticket-detail"],
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "support_ticket_replies" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["owner-support-tickets"] });
          queryClient.invalidateQueries({
            queryKey: ["owner-support-ticket-detail"],
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isOwner, queryClient]);

  return useQuery({
    queryKey: ["owner-support-tickets"],
    enabled: isOwner,
    queryFn: async (): Promise<DeveloperSupportTicketSummary[]> => {
      const data = await callSupportEndpoint<{
        tickets: DeveloperSupportTicketSummary[];
      }>({ action: "owner_list_tickets" });
      return data.tickets ?? [];
    },
  });
}

export function useOwnerTicketDetail(ticketId: string | null, isOwner: boolean) {
  return useQuery({
    queryKey: ["owner-support-ticket-detail", ticketId],
    enabled: isOwner && !!ticketId,
    queryFn: async () => {
      return callSupportEndpoint<{
        ticket: DeveloperSupportTicketSummary;
        replies: SupportTicketReply[];
        internalNotes: SupportTicketInternalNote[];
        auditLogs: SupportTicketAuditLog[];
        attachmentSignedUrl: string | null;
      }>({
        action: "owner_get_ticket_detail",
        ticketId: ticketId!,
      });
    },
  });
}

export function useOwnerReply() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      ticketId: string;
      message: string;
      status?: SupportStatus;
    }) => {
      return callSupportEndpoint<{ ok: true; reply: SupportTicketReply }>({
        action: "owner_reply",
        ticketId: input.ticketId,
        message: input.message.trim(),
        status: input.status,
      });
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["owner-support-tickets"] });
      queryClient.invalidateQueries({
        queryKey: ["owner-support-ticket-detail", vars.ticketId],
      });
    },
  });
}

export function useOwnerUpdateStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { ticketId: string; status: SupportStatus }) => {
      return callSupportEndpoint<{ ok: true; ticket: SupportTicket }>({
        action: "owner_update_status",
        ticketId: input.ticketId,
        status: input.status,
      });
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["owner-support-tickets"] });
      queryClient.invalidateQueries({
        queryKey: ["owner-support-ticket-detail", vars.ticketId],
      });
    },
  });
}

export function useOwnerAddInternalNote() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { ticketId: string; note: string }) => {
      return callSupportEndpoint<{
        ok: true;
        note: SupportTicketInternalNote;
      }>({
        action: "owner_add_internal_note",
        ticketId: input.ticketId,
        note: input.note.trim(),
      });
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({
        queryKey: ["owner-support-ticket-detail", vars.ticketId],
      });
    },
  });
}
