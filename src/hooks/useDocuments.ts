import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { validateUploadFile } from "@/lib/validators/task";
import type { DocumentCategory, DocumentRecord } from "@/types/database";

const BUCKET_NAME = "project-documents";

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 120);
}

export function useDocuments(projectId?: string) {
  const { activeWorkspace } = useAuth();

  return useQuery({
    queryKey: ["documents", activeWorkspace?.id, projectId ?? "all"],
    enabled: Boolean(activeWorkspace?.id),
    queryFn: async (): Promise<DocumentRecord[]> => {
      let query = supabase
        .from("documents")
        .select(
          "*, uploader:profiles!documents_uploaded_by_fkey(id, full_name, avatar_url), project:projects(id, name), task:tasks(id, title)"
        )
        .eq("workspace_id", activeWorkspace!.id)
        .order("created_at", { ascending: false });

      if (projectId) {
        query = query.eq("project_id", projectId);
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as DocumentRecord[];
    },
  });
}

export function useDocumentMutations() {
  const { activeWorkspace, user } = useAuth();
  const queryClient = useQueryClient();

  const uploadDocument = useMutation({
    mutationFn: async (params: {
      file: File;
      projectId: string;
      category: DocumentCategory;
      taskId?: string | null;
    }) => {
      if (!activeWorkspace || !user) throw new Error("Organization context required.");
      const validationError = validateUploadFile(params.file);
      if (validationError) {
        throw new Error(validationError);
      }

      const storagePath = `${activeWorkspace.id}/${params.projectId}/${crypto.randomUUID()}-${sanitizeFilename(
        params.file.name
      )}`;

      const { error: uploadError } = await supabase.storage
        .from(BUCKET_NAME)
        .upload(storagePath, params.file, {
          contentType: params.file.type,
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { data, error: dbError } = await supabase
        .from("documents")
        .insert({
          workspace_id: activeWorkspace.id,
          project_id: params.projectId,
          task_id: params.taskId ?? null,
          uploaded_by: user.id,
          name: params.file.name,
          category: params.category,
          storage_path: storagePath,
          mime_type: params.file.type,
          file_size_bytes: params.file.size,
        })
        .select()
        .single();

      if (dbError) {
        // Rollback orphaned storage object if metadata insert fails
        await supabase.storage.from(BUCKET_NAME).remove([storagePath]);
        throw dbError;
      }

      await supabase.from("activity_logs").insert({
        workspace_id: activeWorkspace.id,
        project_id: params.projectId,
        task_id: params.taskId ?? null,
        actor_id: user.id,
        action: "document_uploaded",
        entity_type: "document",
        entity_id: data.id,
        metadata: { name: params.file.name, category: params.category },
      });

      return data as DocumentRecord;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
  });

  const getSignedUrl = async (doc: DocumentRecord): Promise<string> => {
    const { data, error } = await supabase.storage
      .from(BUCKET_NAME)
      .createSignedUrl(doc.storage_path, 180);

    if (error || !data?.signedUrl) {
      throw error ?? new Error("Could not generate authorized signed URL.");
    }
    return data.signedUrl;
  };

  const renameDocument = useMutation({
    mutationFn: async (params: {
      id: string;
      name: string;
      category: DocumentCategory;
    }) => {
      const { error } = await supabase
        .from("documents")
        .update({ name: params.name, category: params.category })
        .eq("id", params.id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
  });

  const deleteDocument = useMutation({
    mutationFn: async (doc: DocumentRecord) => {
      const { error: dbError } = await supabase
        .from("documents")
        .delete()
        .eq("id", doc.id);
      if (dbError) throw dbError;

      await supabase.storage.from(BUCKET_NAME).remove([doc.storage_path]);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
  });

  return { uploadDocument, getSignedUrl, renameDocument, deleteDocument };
}
