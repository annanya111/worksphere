import * as React from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck } from "lucide-react";
import { useNotifications } from "@/hooks/useNotifications";
import { formatRelativeTimestamp } from "@/lib/date-formatting";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";

export function NotificationsPage() {
  const navigate = useNavigate();
  const { notifications, unreadCount, markAsRead, markAllAsRead } =
    useNotifications();
  const [filter, setFilter] = React.useState<"all" | "unread">("all");

  const list =
    filter === "unread"
      ? notifications.filter((n) => !n.is_read)
      : notifications;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-3xl text-forest">Notifications</h1>
          <p className="text-sm text-ink-secondary">
            Persistent in-app notifications for task assignments, review submissions, approvals, and deadlines.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={filter === "all" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter("all")}
          >
            All ({notifications.length})
          </Button>
          <Button
            type="button"
            variant={filter === "unread" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter("unread")}
          >
            Unread ({unreadCount})
          </Button>
          {unreadCount > 0 && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => markAllAsRead.mutate()}
              disabled={markAllAsRead.isPending}
            >
              <CheckCheck className="size-4" />
              Mark all read
            </Button>
          )}
        </div>
      </div>

      {list.length === 0 ? (
        <EmptyState
          icon={<Bell className="size-5" />}
          title={filter === "unread" ? "No unread notifications" : "No notifications yet"}
          description="In-app alerts appear here when tasks are assigned, commented on, or submitted for review."
        />
      ) : (
        <Card>
          <CardContent className="divide-y divide-line pt-4">
            {list.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 py-3.5 first:pt-2 last:pb-2 sm:flex-row sm:items-center"
              >
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-ink">
                      {item.title}
                    </span>
                    {!item.is_read && <Badge variant="gold">Unread</Badge>}
                  </div>
                  <p className="text-sm text-ink-secondary">{item.message}</p>
                  <span className="text-xs text-ink-secondary/80">
                    {formatRelativeTimestamp(item.created_at)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {!item.is_read && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => markAsRead.mutate(item.id)}
                    >
                      Mark read
                    </Button>
                  )}
                  {item.link_path && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        if (!item.is_read) markAsRead.mutate(item.id);
                        navigate(item.link_path!);
                      }}
                    >
                      Open
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
