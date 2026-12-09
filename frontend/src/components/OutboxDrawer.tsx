import { useEffect, useState } from "react";
import { Bell, Mail, X } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

interface EmailItem {
  id: number;
  recipient_email: string;
  subject: string;
  body_text: string;
  event_type: string;
  delivery_mode: string;
  sent_at: string;
}

interface NotificationItem {
  id: number;
  title: string;
  message: string;
  event_type: string;
  is_read: boolean;
  created_at: string;
}

export function OutboxDrawer() {
  const { user, outboxOpen, setOutboxOpen, refreshUser } = useAuth();
  const [tab, setTab] = useState<"outbox" | "notifications">("outbox");
  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);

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

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0B0F17]/50 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-[#E4E0D8] bg-[#F6F4EF] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E4E0D8] bg-white px-6 py-4">
          <div>
            <h2 className="font-grotesk text-base font-bold text-[#12161F]">Workflow Automation Center</h2>
            <p className="text-xs text-[#525B6C]">Automated emails &amp; real-time stage alerts for {user.email}</p>
          </div>
          <button
            onClick={() => setOutboxOpen(false)}
            className="rounded-lg p-1.5 text-[#525B6C] hover:bg-[#F6F4EF]"
            aria-label="Close drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-[#E4E0D8] bg-white px-6 py-2.5">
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

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {loading ? (
            <p className="text-xs text-[#525B6C]">Loading workflow messages...</p>
          ) : tab === "outbox" ? (
            emails.length === 0 ? (
              <p className="text-xs text-[#525B6C]">No automated emails sent yet.</p>
            ) : (
              emails.map((mail) => (
                <div key={mail.id} className="rounded-xl border border-[#E4E0D8] bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-code rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                      {mail.event_type}
                    </span>
                    <span className="text-[11px] text-[#525B6C]">{new Date(mail.sent_at).toLocaleString()}</span>
                  </div>
                  <h4 className="font-grotesk mt-2 text-sm font-bold text-[#12161F]">{mail.subject}</h4>
                  <p className="mt-0.5 text-[11px] text-[#525B6C]">To: {mail.recipient_email} · Mode: {mail.delivery_mode}</p>
                  <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-[#F6F4EF] p-3 font-sans text-xs leading-relaxed text-[#12161F]">
                    {mail.body_text}
                  </pre>
                </div>
              ))
            )
          ) : notifications.length === 0 ? (
            <p className="text-xs text-[#525B6C]">No notifications yet.</p>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`rounded-xl border p-4 ${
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
                      onClick={() => markRead(n.id)}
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
