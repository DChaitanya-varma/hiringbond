import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, Bell, CheckCheck, Mail, Trash2, X } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

interface EmailItem {
  id: number;
  recipient_email: string;
  subject: string;
  body_text: string;
  event_type: string;
  delivery_mode: string;
  delivery_status?: string;
  delivery_error?: string;
  related_type?: string;
  related_id?: number | null;
  link_path?: string;
  sent_at: string;
}

interface NotificationItem {
  id: number;
  title: string;
  message: string;
  event_type: string;
  link_path?: string;
  is_read: boolean;
  created_at: string;
}

export function OutboxDrawer() {
  const { user, outboxOpen, setOutboxOpen, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<"outbox" | "notifications">("outbox");
  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    if (!outboxOpen || !user) return;
    setLoading(true);
    Promise.all([
      apiRequest<EmailItem[]>("/notifications/outbox"),
      apiRequest<NotificationItem[]>("/notifications"),
    ])
      .then(([e, n]) => {
        setEmails(e);
        setNotifications(n);
      })
      .finally(() => setLoading(false));
  }, [outboxOpen, user]);

  if (!outboxOpen || !user) return null;

  const markRead = async (id: number) => {
    await apiRequest(`/notifications/${id}/read`, { method: "POST" });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    refreshUser();
  };

  const handleNavigate = (path?: string) => {
    setOutboxOpen(false);
    navigate(path || "/dashboard");
  };

  const handleClearOutbox = async () => {
    setClearing(true);
    try {
      await apiRequest("/notifications/outbox/clear", { method: "POST" });
      setEmails([]);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      refreshUser();
    } finally {
      setClearing(false);
    }
  };

  const handleDeleteEmail = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    await apiRequest(`/notifications/outbox/${id}`, { method: "DELETE" });
    setEmails((prev) => prev.filter((item) => item.id !== id));
  };

  const handleMarkAllRead = async () => {
    await apiRequest("/notifications/read-all", { method: "POST" });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    refreshUser();
  };

  const handleClearReadAlerts = async () => {
    await apiRequest("/notifications/clear-read", { method: "POST" });
    setNotifications((prev) => prev.filter((n) => !n.is_read));
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0B0F17]/50 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-[#E4E0D8] bg-[#F6F4EF] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E4E0D8] bg-white px-6 py-4">
          <div>
            <h2 className="font-grotesk text-base font-bold text-[#12161F]">Workflow Automation Center</h2>
            <p className="text-xs text-[#525B6C]">Click any message to jump to the related candidate, company, or job</p>
          </div>
          <button
            onClick={() => setOutboxOpen(false)}
            className="rounded-lg p-1.5 text-[#525B6C] hover:bg-[#F6F4EF]"
            aria-label="Close drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E0D8] bg-white px-6 py-2.5">
          <div className="flex gap-2">
            <button
              onClick={() => setTab("outbox")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                tab === "outbox" ? "bg-[#12161F] text-white" : "text-[#525B6C] hover:bg-[#F6F4EF]"
              }`}
            >
              <Mail className="h-3.5 w-3.5" /> Email Outbox ({emails.length})
            </button>
            <button
              onClick={() => setTab("notifications")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                tab === "notifications" ? "bg-[#12161F] text-white" : "text-[#525B6C] hover:bg-[#F6F4EF]"
              }`}
            >
              <Bell className="h-3.5 w-3.5" /> Alerts ({notifications.filter((n) => !n.is_read).length} unread)
            </button>
          </div>
          {tab === "outbox" && emails.length > 0 && (
            <button
              type="button"
              disabled={clearing}
              onClick={handleClearOutbox}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
            >
              <Trash2 className="h-3 w-3" /> {clearing ? "Clearing..." : "Clear Outbox"}
            </button>
          )}
          {tab === "notifications" && notifications.length > 0 && (
            <div className="flex items-center gap-1.5">
              {notifications.some((n) => !n.is_read) && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E4E0D8] bg-[#F6F4EF] px-2.5 py-1 text-[11px] font-semibold text-[#12161F] hover:border-[#0F766E]"
                >
                  <CheckCheck className="h-3 w-3 text-[#0F766E]" /> Read All
                </button>
              )}
              {notifications.some((n) => n.is_read) && (
                <button
                  type="button"
                  onClick={handleClearReadAlerts}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="h-3 w-3" /> Clear Read
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {loading ? (
            <p className="text-xs text-[#525B6C]">Loading workflow messages...</p>
          ) : tab === "outbox" ? (
            emails.length === 0 ? (
              <p className="text-xs text-[#525B6C]">No automated emails sent yet.</p>
            ) : (
              emails.map((mail) => (
                <button
                  key={mail.id}
                  type="button"
                  onClick={() => handleNavigate(mail.link_path)}
                  className="block w-full rounded-xl border border-[#E4E0D8] bg-white p-4 text-left transition hover:border-[#0F766E]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-code rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        {mail.event_type}
                      </span>
                      {mail.delivery_status === "failed" && (
                        <span className="font-mono-code rounded bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700" title={mail.delivery_error}>
                          SMTP Failed
                        </span>
                      )}
                      {mail.delivery_status === "sent" && (
                        <span className="font-mono-code rounded bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                          SMTP Sent
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-[#525B6C]">{new Date(mail.sent_at).toLocaleString()}</span>
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => handleDeleteEmail(e, mail.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") handleDeleteEmail(e as any, mail.id);
                        }}
                        title="Remove message"
                        className="rounded p-1 text-[#525B6C] hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <h4 className="font-grotesk text-sm font-bold text-[#12161F]">{mail.subject}</h4>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-[#0F766E]" />
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#525B6C]">
                    To: {mail.recipient_email} · Mode: {mail.delivery_mode} · Open: {mail.link_path || "/dashboard"}
                  </p>
                  {mail.delivery_error && (
                    <p className="mt-1 text-[11px] text-red-600">SMTP error: {mail.delivery_error}</p>
                  )}
                  <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-[#F6F4EF] p-3 font-sans text-xs leading-relaxed text-[#12161F]">
                    {mail.body_text}
                  </pre>
                </button>
              ))
            )
          ) : notifications.length === 0 ? (
            <p className="text-xs text-[#525B6C]">No notifications yet.</p>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                onClick={() => handleNavigate(n.link_path)}
                className={`cursor-pointer rounded-xl border p-4 transition hover:border-[#0F766E] ${
                  n.is_read ? "border-[#E4E0D8] bg-white" : "border-[#0F766E]/40 bg-emerald-50/40"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-grotesk text-sm font-bold text-[#12161F]">{n.title}</h4>
                    <p className="mt-1 text-xs leading-relaxed text-[#525B6C]">{n.message}</p>
                  </div>
                  {!n.is_read && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        markRead(n.id);
                      }}
                      className="shrink-0 rounded-md border border-[#0F766E] px-2 py-1 text-[11px] font-semibold text-[#0F766E] hover:bg-[#0F766E] hover:text-white"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
