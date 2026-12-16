import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { MessageSquare, TrendingUp } from "lucide-react";
import { useProjects } from "@/hooks/useProjects";
import {
  ProgressUpdatesFeed,
  ProjectDiscussionsPanel,
} from "@/components/communication/CommunicationPanels";
import { cn } from "@/lib/cn";

export function MessagesPage() {
  const { data: projects = [] } = useProjects();
  const [tab, setTab] = React.useState("discussions");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-3xl text-forest">
          Messages &amp; Progress Updates
        </h1>
        <p className="text-sm text-ink-secondary">
          Contextual project discussion threads and structured task progress updates synchronized in real time.
        </p>
      </div>

      <TabsPrimitive.Root value={tab} onValueChange={setTab}>
        <TabsPrimitive.List className="inline-flex gap-1.5 rounded-xl border border-line bg-white p-1.5 shadow-card">
          <TabsPrimitive.Trigger
            value="discussions"
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium",
              tab === "discussions"
                ? "bg-forest text-ivory"
                : "text-ink-secondary hover:bg-ivory-soft"
            )}
          >
            <MessageSquare className="size-3.5" aria-hidden="true" />
            Project Discussions
          </TabsPrimitive.Trigger>
          <TabsPrimitive.Trigger
            value="updates"
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium",
              tab === "updates"
                ? "bg-forest text-ivory"
                : "text-ink-secondary hover:bg-ivory-soft"
            )}
          >
            <TrendingUp className="size-3.5" aria-hidden="true" />
            Progress Updates
          </TabsPrimitive.Trigger>
        </TabsPrimitive.List>

        <TabsPrimitive.Content value="discussions" className="mt-5">
          <ProjectDiscussionsPanel projects={projects} />
        </TabsPrimitive.Content>
        <TabsPrimitive.Content value="updates" className="mt-5">
          <ProgressUpdatesFeed />
        </TabsPrimitive.Content>
      </TabsPrimitive.Root>
    </div>
  );
}
