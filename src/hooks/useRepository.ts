import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import type { Profile, RepositoryItem } from "@/types/database";
import type { RepositoryItemFormValues } from "@/lib/validators/repository";

async function invokeCredentialsFunction<T>(
  body: Record<string, unknown>
): Promise<T> {
  const { data, error } = await supabase.functions.invoke("repository-credentials", {
    body,
  });

  if (error) {
    // Extract descriptive JSON error from Edge Function HTTP error context when present
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === "function") {
      try {
        const parsed = (await context.clone().json()) as { error?: string };
        if (parsed?.error) {
          throw new Error(parsed.error);
        }
      } catch (inner) {
        if (inner instanceof Error && inner.message && !inner.message.includes("JSON")) {
          throw inner;
        }
      }
    }
    throw new Error(error.message || "Credential vault service error.");
  }

  if (data && typeof data === "object" && "error" in data && (data as { error?: string }).error) {
    throw new Error(String((data as { error: string }).error));
  }

  return data as T;
}

export function useCredentialVaultStatus() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["credential-vault-status", user?.id],
    enabled: Boolean(user?.id),
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<{ configured: boolean }> => {
      try {
        const res = await invokeCredentialsFunction<{ configured?: boolean }>({
          action: "status",
        });
        return { configured: Boolean(res?.configured) };
      } catch {
        return { configured: false };
      }
    },
  });
}

export function useRepositoryItems() {
  const { activeWorkspace, user } = useAuth();

  return useQuery({
    queryKey: ["repository-items", activeWorkspace?.id, user?.id],
    enabled: Boolean(activeWorkspace?.id),
    queryFn: async (): Promise<RepositoryItem[]> => {
      const wsId = activeWorkspace!.id;
      const [itemsRes, membersRes] = await Promise.all([
        supabase
          .from("repository_items")
          .select(
            "*, creator:profiles!repository_items_created_by_fkey(id, full_name, avatar_url, department), project:projects(id, name)"
          )
          .eq("workspace_id", wsId)
          .order("updated_at", { ascending: false }),
        supabase
          .from("repository_item_members")
          .select(
            "item_id, user_id, profile:profiles!repository_item_members_user_id_fkey(id, full_name, avatar_url, email)"
          )
          .eq("workspace_id", wsId),
      ]);

      if (itemsRes.error) throw itemsRes.error;
      if (membersRes.error) throw membersRes.error;

      const sharedByItem = new Map<string, Profile[]>();
      const sharedIdsByItem = new Map<string, string[]>();

      for (const row of (membersRes.data ?? []) as Record<string, unknown>[]) {
        const itemId = row.item_id as string;
        const uid = row.user_id as string;
        const prof = row.profile as Profile | null;

        if (uid) {
          const ids = sharedIdsByItem.get(itemId) ?? [];
          if (!ids.includes(uid)) ids.push(uid);
          sharedIdsByItem.set(itemId, ids);
        }
        if (prof) {
          const list = sharedByItem.get(itemId) ?? [];
          if (!list.some((p) => p.id === prof.id)) list.push(prof);
          sharedByItem.set(itemId, list);
        }
      }

      return ((itemsRes.data ?? []) as unknown as RepositoryItem[]).map((item) => ({
        ...item,
        shared_members: sharedByItem.get(item.id) ?? [],
        shared_user_ids: sharedIdsByItem.get(item.id) ?? [],
      }));
    },
  });
}

export function useRepositoryMutations() {
  const { activeWorkspace, user } = useAuth();
  const queryClient = useQueryClient();

  const createItem = useMutation({
    mutationFn: async (values: RepositoryItemFormValues) => {
      if (!activeWorkspace || !user) {
        throw new Error("Organization session required.");
      }

      const tags = Array.from(
        new Set(
          (values.tagsText ?? "")
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        )
      );

      if (values.category === "Credentials") {
        const res = await invokeCredentialsFunction<{ itemId: string }>({
          action: "save",
          workspaceId: activeWorkspace.id,
          title: values.title.trim(),
          websiteUrl: values.website_url.trim(),
          username: (values.credential_username ?? "").trim(),
          password: values.credential_password ?? "",
          description: values.description.trim(),
          projectId: values.project_id || null,
          tags,
          visibility: values.visibility === "private" ? "private" : "selected",
          sharedUserIds: values.shared_user_ids ?? [],
        });
        return { id: res.itemId } as RepositoryItem;
      }

      const { data: created, error } = await supabase
        .from("repository_items")
        .insert({
          workspace_id: activeWorkspace.id,
          project_id: values.project_id || null,
          title: values.title.trim(),
          category: values.category,
          description: values.description.trim(),
          website_url: values.website_url.trim(),
          tags,
          visibility: values.visibility,
          created_by: user.id,
        })
        .select()
        .single();

      if (error) throw error;

      if (values.visibility === "selected" && values.shared_user_ids.length > 0) {
        const uniqueUsers = Array.from(
          new Set(values.shared_user_ids.filter((id) => Boolean(id) && id !== user.id))
        );
        if (uniqueUsers.length > 0) {
          const { error: shareErr } = await supabase
            .from("repository_item_members")
            .insert(
              uniqueUsers.map((uid) => ({
                workspace_id: activeWorkspace.id,
                item_id: created.id,
                user_id: uid,
                added_by: user.id,
              }))
            );
          if (shareErr) {
            await supabase.from("repository_items").delete().eq("id", created.id);
            throw shareErr;
          }
        }
      }

      await supabase.from("activity_logs").insert({
        workspace_id: activeWorkspace.id,
        project_id: values.project_id || null,
        actor_id: user.id,
        action: "repository_resource_created",
        entity_type: "repository_item",
        entity_id: created.id,
        metadata: { name: created.title, category: created.category },
      });

      return created as RepositoryItem;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["repository-items"] });
      void queryClient.invalidateQueries({ queryKey: ["activity-logs"] });
    },
  });

  const updateItem = useMutation({
    mutationFn: async ({
      id,
      values,
    }: {
      id: string;
      values: RepositoryItemFormValues;
    }) => {
      if (!activeWorkspace || !user) {
        throw new Error("Organization session required.");
      }

      const tags = Array.from(
        new Set(
          (values.tagsText ?? "")
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        )
      );

      if (values.category === "Credentials") {
        const res = await invokeCredentialsFunction<{ itemId: string }>({
          action: "save",
          id,
          workspaceId: activeWorkspace.id,
          title: values.title.trim(),
          websiteUrl: values.website_url.trim(),
          username: (values.credential_username ?? "").trim(),
          password: values.credential_password ?? "",
          description: values.description.trim(),
          projectId: values.project_id || null,
          tags,
          visibility: values.visibility === "private" ? "private" : "selected",
          sharedUserIds: values.shared_user_ids ?? [],
        });
        return { id: res.itemId } as RepositoryItem;
      }

      const { data: updated, error } = await supabase
        .from("repository_items")
        .update({
          project_id: values.project_id || null,
          title: values.title.trim(),
          category: values.category,
          description: values.description.trim(),
          website_url: values.website_url.trim(),
          tags,
          visibility: values.visibility,
        })
        .eq("id", id)
        .eq("workspace_id", activeWorkspace.id)
        .select()
        .single();

      if (error) throw error;

      const { error: clearErr } = await supabase
        .from("repository_item_members")
        .delete()
        .eq("item_id", id);
      if (clearErr) throw clearErr;

      if (values.visibility === "selected" && values.shared_user_ids.length > 0) {
        const uniqueUsers = Array.from(
          new Set(values.shared_user_ids.filter((uid) => Boolean(uid) && uid !== updated.created_by))
        );
        if (uniqueUsers.length > 0) {
          const { error: shareErr } = await supabase
            .from("repository_item_members")
            .insert(
              uniqueUsers.map((uid) => ({
                workspace_id: activeWorkspace.id,
                item_id: id,
                user_id: uid,
                added_by: user.id,
              }))
            );
          if (shareErr) throw shareErr;
        }
      }

      return updated as RepositoryItem;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["repository-items"] });
      void queryClient.invalidateQueries({ queryKey: ["activity-logs"] });
    },
  });

  const deleteItem = useMutation({
    mutationFn: async (id: string) => {
      if (!activeWorkspace) throw new Error("Organization session required.");
      const { error } = await supabase
        .from("repository_items")
        .delete()
        .eq("id", id)
        .eq("workspace_id", activeWorkspace.id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["repository-items"] });
      void queryClient.invalidateQueries({ queryKey: ["activity-logs"] });
    },
  });

  const revealCredential = useMutation({
    mutationFn: async ({
      itemId,
      mode,
    }: {
      itemId: string;
      mode: "reveal" | "copy";
    }) => {
      if (!activeWorkspace || !user) {
        throw new Error("Organization session required.");
      }
      return invokeCredentialsFunction<{ username: string; password: string }>({
        action: mode,
        workspaceId: activeWorkspace.id,
        itemId,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["activity-logs"] });
    },
  });

  return { createItem, updateItem, deleteItem, revealCredential };
}
