"use client";

import { useState, useEffect, useRef } from "react";
import { 
  Bell, 
  Volume2, 
  VolumeX, 
  Trash2, 
  CheckCheck, 
  Share2, 
  Zap,
  ShieldAlert,
  BarChart3,
  Lightbulb,
  Settings,
  ChevronRight,
  Info
} from "lucide-react";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import { R } from "@/app/lib/radii";
import { Z } from "@/app/lib/elevation";
import { M } from "@/app/lib/motion";
import { TOPBAR } from "@/app/lib/nav";
import { DROPDOWN } from "@/app/lib/overlays";
import Link from "next/link";
import { ExportShareModal, ShareData } from "./ExportShareModal";
import { useTranslation } from "@/app/i18n";
import { useEscapeClose } from "@/app/hooks/useEscapeClose";
import { isDemoDataEnabled } from "@/app/lib/demo-mode";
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
  link: n.action_link ?? undefined,
  linkText: undefined,
});

export function NotificationCenter() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [notificationPollTemplates, setNotificationPollTemplates] = useState<Notification[]>([]);
  const [activeFilter, setActiveFilter] = useState("Semua");
  const [newNotifPing, setNewNotifPing] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [selectedNotifForShare, setSelectedNotifForShare] = useState<ShareData | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);

  useEscapeClose({
    isOpen,
    onClose: () => setIsOpen(false),
    triggerRef: bellRef,
  });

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

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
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

  const handleShare = (n: Notification) => {
    setSelectedNotifForShare({
      title: n.title,
      type: "insight",
      content: n.message,
      urgency: n.urgency
    });
    setShareModalOpen(true);
  };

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
  const getUrgencyColor = (u: Urgency) => {
    if (u === "tinggi") return "bg-danger-bg text-danger-text";
    if (u === "sedang") return "bg-warning-bg text-warning-text";
    return "bg-neutral-bg text-neutral-text";
  };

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
    <div className="relative" ref={dropdownRef}>
      {/* Bell Button */}
      <button 
        ref={bellRef}
        onClick={() => setIsOpen(!isOpen)}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={`${t("notif.title")}${unreadCount > 0 ? `, ${unreadCount} ${t("notif.filter.unread").toLowerCase()}` : ""}`}
        className={cn(TOPBAR.iconButton, isOpen && "bg-bg-muted")}
      >
        <Bell className={cn("size-4.5", newNotifPing && "animate-bounce")} aria-hidden="true" />

        {/* Fix #6: show the count up to 9, then "9+". Red badge from the Topbar board. */}
        {unreadCount > 0 && (
          <span aria-hidden="true" className={TOPBAR.badge}>
            {unreadCount <= 9 ? unreadCount : "9+"}
          </span>
        )}
      </button>

      {/* Dropdown Panel */}
      {isOpen && (
        <div 
          className={cn(DROPDOWN.size.notificationPanel, "flex flex-col overflow-hidden rounded-3xl border border-border-panel bg-bg-panel text-text-primary shadow-e2 dark:bg-bg-nested", Z.dropdown, M.dropdownEnter)}
        >
            {/* Header */}
            <div className={cn("sticky top-0 border-b border-border-divider bg-inherit px-5 py-4", Z.raised)}>
               <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                     <h3 className={cn(T.h4, "text-text-primary")}>{t("notif.header")}</h3>
                     <span className={cn(T.micro, "rounded-full bg-bg-muted px-2 py-0.5 text-text-strong tabular-nums")}>{unreadCount} {t("notif.new")}</span>
                  </div>
                  <div className="flex items-center gap-2">
                     <button 
                       onClick={() => setIsMuted(!isMuted)}
                       aria-label={isMuted ? t("notif.unmute") : t("notif.mute")}
                       aria-pressed={isMuted}
                       className="pressable flex size-11 items-center justify-center rounded-full text-text-strong hover:bg-bg-muted"
                     >
                        {isMuted
                          ? <VolumeX className="w-5 h-5" aria-hidden="true" />
                          : <Volume2 className="w-5 h-5" aria-hidden="true" />}
                     </button>
                     <button 
                       onClick={markAllRead}
                       aria-label={t("notif.mark.all")}
                       title={t("notif.mark.all")}
                       className="pressable flex size-11 items-center justify-center rounded-full text-text-strong hover:bg-bg-muted"
                     >
                        <CheckCheck className="w-5 h-5" aria-hidden="true" />
                     </button>
                  </div>
               </div>

               {/* Filters */}
               <div className="flex gap-1 rounded-full bg-bg-muted p-1">
                  {filters.map(f => (
                    <button 
                      key={f.id}
                      onClick={() => setActiveFilter(f.id)}
                      className={cn(
                        T.buttonSm,
                        "min-h-11 flex-1 rounded-full",
                        activeFilter === f.id ? "bg-bg-panel text-text-primary shadow-e1" : "text-text-strong hover:text-text-primary"
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
               </div>
            </div>

            {/* Content List */}
            <div className="no-scrollbar flex-1 overflow-y-auto overscroll-contain">
               {filteredNotifs.length > 0 ? (
                 <div className="divide-y divide-border-divider">
                    {filteredNotifs.map((n) => (
                      <div 
                        key={n.id} 
                        className={cn(
                          "px-5 py-4 transition-colors group relative flex gap-3",
                          !n.isRead && "bg-bg-muted/40"
                        )}
                      >
                         {/* Icon Box */}
                         <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-bg-muted">
                            {getIcon(n.type)}
                         </div>

                         {/* Text Content */}
                         <div className="flex-1 space-y-2">
                            <div className="flex items-center justify-between">
                               <div className="flex items-center gap-2">
                                  <h4 className={cn(T.bodyEmphasis, "leading-tight text-text-primary")}>{n.title}</h4>
                                  {!n.isRead && <span className="size-2 rounded-full bg-action-ink" aria-hidden="true" />}
                               </div>
                               <button 
                                 onClick={() => removeNotif(n.id)}
                                 aria-label={t("notif.delete")}
                                 className="pressable -my-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-text-secondary hover:text-danger-text [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                               >
                                  <Trash2 className="size-4" aria-hidden="true" />
                               </button>
                            </div>
                            <p className={cn("line-clamp-2 text-text-secondary", T.caption)}>{n.message}</p>
                            
                            <div className="flex items-center justify-between pt-2">
                               <div className="flex items-center gap-3">
                                  <span className={cn("text-text-secondary", T.label)}>
                                    {n.time === "__just_now__" ? t("notif.just_now") : n.time}
                                  </span>
                                  <span className={cn(
                                    T.micro, "px-2 py-0.5",
                                    R.full,
                                    getUrgencyColor(n.urgency)
                                  )}>
                                     {t(`notif.urgency.${n.urgency}`)}
                                  </span>
                               </div>
                               
                               <div className="flex items-center gap-2">
                                  {n.link && (
                                    <Link 
                                      href={n.link}
                                      onClick={() => { toggleRead(n.id); setIsOpen(false); }}
                                      className={cn(T.buttonSm, "flex min-h-11 items-center gap-1.5 rounded-full border border-border-control bg-bg-field px-3.5 text-text-primary hover:bg-bg-muted")}
                                    >
                                       {n.linkText || t("notif.view")} <ChevronRight className="size-3" aria-hidden="true" />
                                    </Link>
                                  )}
                                  <button 
                                    onClick={() => handleShare(n)}
                                    aria-label={t("notif.share")}
                                    className="pressable flex size-11 items-center justify-center rounded-full text-text-secondary hover:bg-bg-muted hover:text-text-primary"
                                  >
                                     <Share2 className="size-4" aria-hidden="true" />
                                  </button>
                               </div>
                            </div>
                         </div>
                      </div>
                    ))}
                 </div>
               ) : (
                 <div className="flex flex-col items-center px-8 py-16 text-center">
                    <div className="mb-5 flex size-16 items-center justify-center rounded-full bg-bg-muted">
                       <Bell className="size-7 text-text-secondary" aria-hidden="true" />
                    </div>
                    <p className={cn(T.bodyEmphasis, "text-text-primary")}>{t("notif.empty")}</p>
                    <p className={cn("mt-2 text-text-secondary", T.label)}>{t("notif.empty.desc")}</p>
                 </div>
               )}
            </div>

            {/* Footer */}
            <div className={cn("sticky bottom-0 flex items-center justify-between border-t border-border-divider bg-inherit px-5 py-3", Z.raised)}>
               <p className={cn(T.caption, "flex items-center gap-2 text-text-secondary")}>
                  <span className="size-1.5 rounded-full bg-action-ink" aria-hidden="true" />
                  {isDemoDataEnabled() ? t("notif.polling") : t("notif.live")} · {lastPolled.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
               </p>
               <Link 
                 href="/pengaturan" 
                 onClick={() => setIsOpen(false)}
                 className={cn(T.buttonSm, "flex min-h-11 items-center gap-1.5 text-text-primary hover:underline")}
               >
                  {t("notif.settings")} <ChevronRight className="w-3 h-3" />
               </Link>
            </div>
        </div>
      )}

      {selectedNotifForShare && (
        <ExportShareModal 
          isOpen={shareModalOpen}
          onClose={() => setShareModalOpen(false)}
          data={selectedNotifForShare}
        />
      )}
    </div>
  );
}
