import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { SYSTEM_CULTURAL_TEMPLATES } from "@/lib/cultural-templates";
import type { ProjectTemplate } from "@/types/database";

export function useProjectTemplates() {
  const { activeWorkspace } = useAuth();

  return useQuery({
    queryKey: ["project-templates", activeWorkspace?.id],
    queryFn: async (): Promise<ProjectTemplate[]> => {
      const { data, error } = await supabase
        .from("project_templates")
        .select("*")
        .order("is_system", { ascending: false })
        .order("name", { ascending: true });

      if (error) {
        return SYSTEM_CULTURAL_TEMPLATES;
      }

      const rows = (data ?? []) as unknown as ProjectTemplate[];
      return rows.length > 0 ? rows : SYSTEM_CULTURAL_TEMPLATES;
    },
  });
}
