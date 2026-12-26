"use client";

import { useState, useEffect, useRef } from "react";
import { 
  Bell, 
  Volume2, 
  VolumeX, 
  Trash2, 
  CheckCheck,
  Zap,
  ShieldAlert,
  BarChart3,
  Lightbulb,
  Settings,
  Info
} from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from "@/app/components/ui/empty";
import { Popover, PopoverContent, PopoverTrigger } from "@/app/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/app/components/ui/toggle-group";
import { Tip } from "@/app/components/ui/tooltip";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import { TOPBAR } from "@/app/lib/nav";
import Link from "next/link";
import { useTranslation } from "@/app/i18n";
import { isDemoDataEnabled } from "@/app/lib/demo-mode";
import { insideAppLink } from "@/app/lib/notification-link";
import {
  fetchNotifications,
  markNotificationRead,
  type NotificationRead as ApiNotification,
} from "@/app/lib/notification-client";

// --- Types ---

type Urgency = "tinggi" | "sedang" | "rendah";
type NotifType = "anomali" | "kritis" | "prediksi" | "peluang" | "sistem";

interface Notification {
  id: string;
  type: NotifType;
  title: string;
  message: string;
  time: string;
  urgency: Urgency;
  isRead: boolean;
  link?: string;
  linkText?: string;
}

const MAX_NOTIFICATIONS = 50;
const POLL_INTERVAL_MS = 30_000;

// --- Mappers: backend API → UI types ---

const mapPriority = (p: ApiNotification["priority"]): Urgency => {
  if (p === "CRITICAL" || p === "HIGH") return "tinggi";
  if (p === "MEDIUM") return "sedang";
  return "rendah";
};

const mapCategory = (
  cat: ApiNotification["category"],
  priority: ApiNotification["priority"],
): NotifType => {
  if (cat === "INVENTORY") return priority === "CRITICAL" || priority === "HIGH" ? "kritis" : "prediksi";
  if (cat === "AI_INSIGHT") return priority === "CRITICAL" || priority === "HIGH" ? "anomali" : "prediksi";
  if (cat === "SALES") return "peluang";
  return "sistem";
};

const relativeTime = (iso: string): string => {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "__just_now__";
  if (mins < 60) return `${mins} menit lalu`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} jam lalu`;
  return `${Math.floor(hrs / 24)} hari lalu`;
};

const mapApiNotification = (n: ApiNotification): Notification => ({
  id: n.id,
  type: mapCategory(n.category, n.priority),
  title: n.title,
  message: n.message,
  time: relativeTime(n.created_at),
  urgency: mapPriority(n.priority),
  isRead: n.is_read,
  link: insideAppLink(n.action_link),
  linkText: undefined,
});

interface NotificationPanelProps {
  notifications: Notification[];
  unreadCount: number;
  isMuted: boolean;
  onMute: (muted: boolean) => void;
  activeFilter: string;
  onFilter: (filter: string) => void;
  lastPolled: Date;
  onMarkAllRead: () => void;
  onRemove: (id: string) => void;
  /** A link was followed: read, and the panel closes. */
  onOpen: (id: string) => void;
}

/** The list itself, built only while it is open. */
function NotificationPanel({
  notifications,
  unreadCount,
  isMuted,
  onMute,
  activeFilter,
  onFilter,
  lastPolled,
  onMarkAllRead,
  onRemove,
  onOpen,
}: NotificationPanelProps) {
  const { t } = useTranslation();

  const filters = [
    { label: t("notif.filter.all"), id: "Semua" },
    { label: t("notif.filter.unread"), id: "Belum Dibaca" },
    { label: t("notif.filter.anomaly"), id: "Anomali" },
    { label: t("notif.filter.critical"), id: "Kritis" }
  ];

  const filteredNotifs = notifications.filter(n => {
    if (activeFilter === "Semua") return true;
    if (activeFilter === "Belum Dibaca") return !n.isRead;
    if (activeFilter === "Anomali") return n.type === "anomali";
    if (activeFilter === "Kritis") return n.type === "kritis";
    return true;
  });

  // Status pairs from the Ritma palette (text on its own tinted background).
  const urgencyBadge = { tinggi: "danger", sedang: "warning", rendah: "muted" } as const;

  const getIcon = (type: NotifType) => {
    switch (type) {
      case "anomali": return <Zap className="size-4 text-warning-text" aria-hidden="true" />;
      case "kritis": return <ShieldAlert className="size-4 text-danger-text" aria-hidden="true" />;
      case "prediksi": return <BarChart3 className="size-4 text-action-ink" aria-hidden="true" />;
      case "peluang": return <Lightbulb className="size-4 text-action-ink" aria-hidden="true" />;
      case "sistem": return <Settings className="size-4 text-text-strong" aria-hidden="true" />;
      default: return <Info className="size-4 text-text-strong" aria-hidden="true" />;
    }
  };

  return (
    <>
      <div className="shrink-0 border-b border-border-divider px-4 py-4 sm:px-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h2 className={cn(T.title, "m-0 text-text-primary")}>{t("notif.header")}</h2>
            <Badge>
              {unreadCount} {t("notif.new")}
            </Badge>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onMute(!isMuted)}
              aria-label={isMuted ? t("notif.unmute") : t("notif.mute")}
              aria-pressed={isMuted}
              className="hover:bg-bg-muted"
            >
              {isMuted ? <VolumeX className="size-5" aria-hidden="true" /> : <Volume2 className="size-5" aria-hidden="true" />}
            </Button>
            <Tip text={t("notif.mark.all")}>
              <Button
                variant="ghost"
                size="icon"
                onClick={onMarkAllRead}
                aria-label={t("notif.mark.all")}
                className="hover:bg-bg-muted"
              >
                <CheckCheck className="size-5" aria-hidden="true" />
              </Button>
            </Tip>
          </div>
        </div>

        <ToggleGroup aria-label={t("notif.header")} value={activeFilter} onValueChange={onFilter}>
          {filters.map((f) => (
            <ToggleGroupItem key={f.id} value={f.id} className="px-2">
              {f.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {filteredNotifs.length > 0 ? (
          <ul className="m-0 list-none divide-y divide-border-divider p-0">
            {filteredNotifs.map((n) => (
              <li key={n.id} className={cn("group flex gap-3 px-4 py-4 sm:px-5", !n.isRead && "bg-bg-muted/40")}>
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-bg-muted">
                  {getIcon(n.type)}
                </span>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className={cn(T.bodyEmphasis, "m-0 flex min-w-0 items-center gap-2 leading-tight text-text-primary")}>
                      {n.title}
                      {!n.isRead && <span className="size-2 shrink-0 rounded-full bg-action-ink" aria-hidden="true" />}
                    </h3>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onRemove(n.id)}
                      aria-label={t("notif.delete")}
                      className="-my-2 -mr-2 group-hover:opacity-100 hover:text-danger-text focus-visible:opacity-100 [@media(hover:hover)]:opacity-0"
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                  <p className={cn(T.caption, "m-0 line-clamp-2 text-text-secondary")}>{n.message}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-3">
                      <span className={cn(T.caption, "text-text-secondary")}>
                        {n.time === "__just_now__" ? t("notif.just_now") : n.time}
                      </span>
                      <Badge variant={urgencyBadge[n.urgency]}>{t(`notif.urgency.${n.urgency}`)}</Badge>
                    </div>
                    {n.link && (
                      <Button asChild variant="outline">
                        <Link href={n.link} onClick={() => onOpen(n.id)}>
                          {n.linkText || t("notif.view")}
                        </Link>
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty className="px-8 py-16">
            <EmptyMedia>
              <Bell />
            </EmptyMedia>
            <EmptyTitle>{t("notif.empty")}</EmptyTitle>
            <EmptyDescription>{t("notif.empty.desc")}</EmptyDescription>
          </Empty>
        )}
      </div>

      <p className={cn(T.caption, "m-0 flex shrink-0 items-center gap-2 border-t border-border-divider px-4 py-3 text-text-secondary sm:px-5")}>
        <span className="size-1.5 rounded-full bg-action-ink" aria-hidden="true" />
        {isDemoDataEnabled() ? t("notif.polling") : t("notif.live")} · {lastPolled.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
      </p>
    </>
  );
}

export function NotificationCenter() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [notificationPollTemplates, setNotificationPollTemplates] = useState<Notification[]>([]);
  const [activeFilter, setActiveFilter] = useState("Semua");
  const [newNotifPing, setNewNotifPing] = useState(false);

  const unreadCount = notifications.filter(n => !n.isRead).length;

  // --- Logic ---

  const [lastPolled, setLastPolled] = useState<Date>(new Date());
  const pollCountRef = useRef(0);
  const pingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // === Demo mode: load seed data + fake polling ===
  useEffect(() => {
    if (!isDemoDataEnabled()) return;

    let cancelled = false;
    void import("@/app/demo/notifications").then(({ DEMO_NOTIFICATIONS, DEMO_NOTIFICATION_POLL_TEMPLATES }) => {
      if (!cancelled) {
        setNotifications(DEMO_NOTIFICATIONS);
        setNotificationPollTemplates(DEMO_NOTIFICATION_POLL_TEMPLATES);
      }
    });

    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!isDemoDataEnabled() || notificationPollTemplates.length === 0) return;

    const poll = () => {
      if (isMuted) return;
      const template = notificationPollTemplates[pollCountRef.current % notificationPollTemplates.length];
      const newNotif: Notification = { ...template, id: `poll-${Date.now()}`, time: "__just_now__" };
      pollCountRef.current += 1;
      setNotifications(prev => [newNotif, ...prev].slice(0, MAX_NOTIFICATIONS));
      setLastPolled(new Date());
      setNewNotifPing(true);
      if (pingTimerRef.current) clearTimeout(pingTimerRef.current);
      pingTimerRef.current = setTimeout(() => setNewNotifPing(false), 3000);
    };

    const timer = setTimeout(poll, 8000);
    const interval = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      if (pingTimerRef.current) clearTimeout(pingTimerRef.current);
    };
  }, [isMuted, notificationPollTemplates]);

  // === Non-demo mode: fetch real notifications + polling ===
  useEffect(() => {
    if (isDemoDataEnabled()) return;

    let cancelled = false;

    const load = (isBackground = false) => {
      fetchNotifications({ limit: 50 })
        .then((res) => {
          if (cancelled) return;
          const mapped = res.items.map(mapApiNotification);
          if (isBackground) {
            // Merge: prepend new (unseen) items, preserve local read state for existing
            setNotifications((prev) => {
              const prevIds = new Set(prev.map((n) => n.id));
              const newItems = mapped.filter((m) => !prevIds.has(m.id));
              if (newItems.length === 0) return prev;
              if (!isMuted) {
                setNewNotifPing(true);
                if (pingTimerRef.current) clearTimeout(pingTimerRef.current);
                pingTimerRef.current = setTimeout(() => setNewNotifPing(false), 3000);
              }
              return [...newItems, ...prev].slice(0, MAX_NOTIFICATIONS);
            });
          } else {
            setNotifications(mapped.slice(0, MAX_NOTIFICATIONS));
          }
          setLastPolled(new Date());
        })
        .catch(() => { /* silent — keep existing list */ });
    };

    load(false);
    const interval = setInterval(() => load(true), POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
      if (pingTimerRef.current) clearTimeout(pingTimerRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const markAllRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
    if (!isDemoDataEnabled()) {
      const unreadIds = notifications.filter(n => !n.isRead).map(n => n.id);
      for (const id of unreadIds) {
        void markNotificationRead(id).catch(() => { /* best-effort */ });
      }
    }
  };

  const toggleRead = (id: string) => {
    setNotifications(prev =>
      prev.map(n => n.id === id ? { ...n, isRead: !n.isRead } : n)
    );
    if (!isDemoDataEnabled()) {
      const target = notifications.find(n => n.id === id);
      if (target && !target.isRead) {
        void markNotificationRead(id).catch(() => { /* best-effort */ });
      }
    }
  };

  const removeNotif = (id: string) => setNotifications(prev => prev.filter(n => n.id !== id));

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label={`${t("notif.title")}${unreadCount > 0 ? `, ${unreadCount} ${t("notif.filter.unread").toLowerCase()}` : ""}`}
          className="relative data-open:bg-bg-muted"
        >
          <Bell className={cn("size-4.5", newNotifPing && "animate-bounce")} aria-hidden="true" />

          {/* Fix #6: show the count up to 9, then "9+". Red badge from the Topbar board. */}
          {unreadCount > 0 && (
            <span aria-hidden="true" className={TOPBAR.badge}>
              {unreadCount <= 9 ? unreadCount : "9+"}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        aria-label={t("notif.title")}
        className="flex max-h-[min(43.75rem,var(--radix-popover-content-available-height))] w-110 flex-col overflow-hidden rounded-3xl p-0"
      >
        <NotificationPanel
          notifications={notifications}
          unreadCount={unreadCount}
          isMuted={isMuted}
          onMute={setIsMuted}
          activeFilter={activeFilter}
          onFilter={setActiveFilter}
          lastPolled={lastPolled}
          onMarkAllRead={markAllRead}
          onRemove={removeNotif}
          onOpen={(id) => {
            toggleRead(id);
            setIsOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
