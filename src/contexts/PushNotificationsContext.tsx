import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { PushNotificationService } from "@/services/PushNotificationService";
import { useAuth } from "./AuthContext";

export type LocalNotice = { id: string; title: string; body: string; type?: string; data: Record<string, unknown>; receivedAt: string; read: boolean };
export type PushState = "idle" | "activating" | "enabled" | "denied" | "configuration" | "token" | "api" | "unsupported";
type Value = { notices: LocalNotice[]; unread: number; state: PushState; error: string | null; enable: () => Promise<void>; markAllRead: () => void; open: (notice: LocalNotice) => void };
const Context = createContext<Value | undefined>(undefined);
const MAX = 50; const key = (id: string) => `aprovia:notifications:${id}`;
const merge = (a: LocalNotice[], b: LocalNotice[]) => [...a, ...b].reduce<LocalNotice[]>((all, item) => all.some(value => value.id === item.id) ? all : [...all, item], []).sort((x, y) => y.receivedAt.localeCompare(x.receivedAt)).slice(0, MAX);

export function PushNotificationsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth(); const router = useRouter();
  const [notices, setNotices] = useState<LocalNotice[]>([]); const [state, setState] = useState<PushState>("idle"); const [error, setError] = useState<string | null>(null);
  const owner = useRef<string | null>(null); const seen = useRef(new Set<string>()); const writes = useRef(new Map<string, Promise<void>>());
  const save = useCallback((userId: string, items: LocalNotice[]) => { const previous = writes.current.get(userId) ?? Promise.resolve(); const next = previous.catch(() => {}).then(() => AsyncStorage.setItem(key(userId), JSON.stringify(items))).catch(() => {}); writes.current.set(userId, next); }, []);
  const toNotice = useCallback((notification: any): LocalNotice => ({ id: String(notification.request.identifier), title: notification.request.content.title || "AprovIA", body: notification.request.content.body || "", type: typeof notification.request.content.data?.type === "string" ? notification.request.content.data.type : undefined, data: notification.request.content.data || {}, receivedAt: new Date().toISOString(), read: false }), []);
  const update = useCallback((userId: string, change: (items: LocalNotice[]) => LocalNotice[]) => { if (owner.current !== userId) return; setNotices(current => { const next = change(current); save(userId, next); return next; }); }, [save]);
  const capture = useCallback((userId: string, notification: any) => { const item = toNotice(notification); if (owner.current !== userId || seen.current.has(item.id)) return; seen.current.add(item.id); update(userId, current => [item, ...current.filter(value => value.id !== item.id)].slice(0, MAX)); }, [toNotice, update]);
  const open = useCallback((notice: LocalNotice) => {
    const userId = owner.current; if (userId) update(userId, current => current.map(item => item.id === notice.id ? { ...item, read: true } : item));
    if (notice.type === "exam_published" && typeof notice.data.examId === "string" && notice.data.examId) router.push({ pathname: "/exams", params: { examId: notice.data.examId } } as any);
    else if (notice.type === "material_created" && typeof notice.data.conteudo === "string" && notice.data.conteudo) router.push({ pathname: "/materials", params: { folder: notice.data.conteudo } } as any);
    else if (notice.type === "daily_reminder") router.push("/chat" as any);
  }, [router, update]);
  useEffect(() => {
    const userId = user?.id == null ? null : String(user.id); owner.current = userId; seen.current = new Set(); setNotices([]); setError(null); setState("idle"); if (!userId) return;
    void AsyncStorage.getItem(key(userId)).then(raw => { if (owner.current !== userId || !raw) return; const saved = JSON.parse(raw) as LocalNotice[]; saved.forEach(item => seen.current.add(item.id)); setNotices(current => merge(current, saved)); }).catch(() => {});
  }, [user?.id]);
  useEffect(() => {
    const userId = user?.id == null ? null : String(user.id); if (!userId) return;
    const reconcile = async () => { const result = await PushNotificationService.reconcileRegistration(); if (owner.current !== userId) return; if (result.ok) setState("enabled"); else if (result.kind === "permission") setState("denied"); else { setState(result.kind); setError(result.reason); } };
    void reconcile();
    return PushNotificationService.subscribe((notification: any) => capture(userId, notification), (notification: any) => { if (owner.current !== userId) return; capture(userId, notification); open(toNotice(notification)); }, () => { void reconcile(); });
  }, [user?.id, capture, open, toNotice]);
  const enable = useCallback(async () => { setState("activating"); setError(null); const userId = owner.current; const result = await PushNotificationService.requestAndRegister(); if (!userId || owner.current !== userId) return; if (result.ok) setState("enabled"); else { setState(result.kind === "permission" ? "denied" : result.kind); setError(result.reason); } }, []);
  const markAllRead = useCallback(() => { const userId = owner.current; if (userId) update(userId, current => current.map(value => ({ ...value, read: true }))); }, [update]);
  const value = useMemo(() => ({ notices, unread: notices.filter(value => !value.read).length, state, error, enable, markAllRead, open }), [notices, state, error, enable, markAllRead, open]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export const usePushNotifications = () => { const value = useContext(Context); if (!value) throw new Error("PushNotificationsProvider ausente"); return value; };
