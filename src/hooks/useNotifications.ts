import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import type { NotificationItem } from "@/types/database";

export function useNotifications() {
  const { activeWorkspace, user } = useAuth();
  const queryClient = useQueryClient();

  const queryKey = ["notifications", activeWorkspace?.id, user?.id] as const;

  const query = useQuery({
    queryKey,
    enabled: Boolean(activeWorkspace?.id && user?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("workspace_id", activeWorkspace!.id)
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(50);

      if (error) throw error;
      return (data ?? []) as NotificationItem[];
    },
  });

  const markAsRead = useMutation({
    mutationFn: async (notificationId: string) => {
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from("notifications")
        .update({ is_read: true, read_at: nowIso })
        .eq("id", notificationId)
        .eq("user_id", user!.id);
      if (error) throw error;
    },
    onMutate: async (notificationId: string) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<NotificationItem[]>(queryKey);
      const nowIso = new Date().toISOString();
      queryClient.setQueryData<NotificationItem[]>(queryKey, (old) =>
        old
          ? old.map((n) =>
              n.id === notificationId ? { ...n, is_read: true, read_at: nowIso } : n
            )
          : old
      );
      return { previous };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(queryKey, ctx.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const markAllAsRead = useMutation({
    mutationFn: async () => {
      if (!activeWorkspace || !user) return;
      const { error } = await supabase
        .from("notifications")
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq("workspace_id", activeWorkspace.id)
        .eq("user_id", user.id)
        .eq("is_read", false);
      if (error) throw error;
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<NotificationItem[]>(queryKey);
      const nowIso = new Date().toISOString();
      queryClient.setQueryData<NotificationItem[]>(queryKey, (old) =>
        old ? old.map((n) => (n.is_read ? n : { ...n, is_read: true, read_at: nowIso })) : old
      );
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(queryKey, ctx.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const unreadCount = (query.data ?? []).filter((n) => !n.is_read).length;

  return {
    ...query,
    notifications: query.data ?? [],
    unreadCount,
    markAsRead,
    markAllAsRead,
  };
}
