import * as React from "react";
import { useSearchParams } from "react-router-dom";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { BookOpen, FileText } from "lucide-react";
import { cn } from "@/lib/cn";
import { useProjects } from "@/hooks/useProjects";
import { KnowledgeBaseWorkspace } from "@/components/repository/KnowledgeBaseWorkspace";
import { DocumentWorkspace } from "@/components/documents/DocumentWorkspace";

interface RepositoryPageProps {
  defaultTab?: "knowledge" | "documents";
}

export function RepositoryPage({ defaultTab = "knowledge" }: RepositoryPageProps) {
  const { data: projects = [] } = useProjects();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get("tab");
  const initialTab =
    tabParam === "documents" || tabParam === "knowledge" ? tabParam : defaultTab;
  const [activeTab, setActiveTab] = React.useState<"knowledge" | "documents">(
    initialTab
  );

  React.useEffect(() => {
    const param = searchParams.get("tab");
    if (param === "documents" || param === "knowledge") {
      setActiveTab(param);
    } else {
      setActiveTab(defaultTab);
    }
  }, [searchParams, defaultTab]);

  const handleTabChange = (next: string) => {
    const valid = next === "documents" ? "documents" : "knowledge";
    setActiveTab(valid);
    setSearchParams({ tab: valid }, { replace: true });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-3xl text-forest">Repository</h1>
        <p className="text-sm text-ink-secondary">
          Centralized company knowledge base, reference links, and private project documents.
        </p>
      </div>

      <TabsPrimitive.Root value={activeTab} onValueChange={handleTabChange}>
        <TabsPrimitive.List
          aria-label="Repository sections"
          className="inline-flex gap-1.5 rounded-xl border border-line bg-white p-1.5 shadow-card"
        >
          <TabsPrimitive.Trigger
            value="knowledge"
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-secondary",
              activeTab === "knowledge"
                ? "bg-forest text-ivory shadow-sm"
                : "text-ink-secondary hover:bg-ivory-soft hover:text-ink"
            )}
          >
            <BookOpen className="size-3.5" aria-hidden="true" />
            Knowledge Base
          </TabsPrimitive.Trigger>
          <TabsPrimitive.Trigger
            value="documents"
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-secondary",
              activeTab === "documents"
                ? "bg-forest text-ivory shadow-sm"
                : "text-ink-secondary hover:bg-ivory-soft hover:text-ink"
            )}
          >
            <FileText className="size-3.5" aria-hidden="true" />
            Documents
          </TabsPrimitive.Trigger>
        </TabsPrimitive.List>

        <TabsPrimitive.Content value="knowledge" className="mt-5">
          <KnowledgeBaseWorkspace />
        </TabsPrimitive.Content>

        <TabsPrimitive.Content value="documents" className="mt-5">
          <DocumentWorkspace projects={projects} />
        </TabsPrimitive.Content>
      </TabsPrimitive.Root>
    </div>
  );
}
