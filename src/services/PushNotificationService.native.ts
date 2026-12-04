import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { chatApi } from "./api";

const CHANNEL_ID = process.env.EXPO_PUBLIC_ANDROID_NOTIFICATION_CHANNEL?.trim() || "aprovia-notifications";
const timeout = <T,>(promise: Promise<T>, ms = 4000) => Promise.race([promise, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Tempo esgotado")), ms))]);
export type PushRegistrationResult = { ok: true; token: string } | { ok: false; kind: "unsupported" | "permission" | "configuration" | "token" | "api"; reason: string };

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }) });
let registeredToken: string | null = null;
let registration: { generation: number; promise: Promise<PushRegistrationResult> } | null = null;
let sessionGeneration = 0;

function projectId(): string {
  const value = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
  if (!value) throw new Error("Configuração ausente: defina extra.eas.projectId com o ID do projeto EAS e gere um novo build.");
  return value;
}
async function expoToken(requestPermission: boolean): Promise<string> {
  if (!Device.isDevice) throw new Error("Notificações push exigem um dispositivo físico ou emulador compatível com Google Play.");
  if (Platform.OS === "android") await Notifications.setNotificationChannelAsync(CHANNEL_ID, { name: "AprovIA", importance: Notifications.AndroidImportance.HIGH });
  let status = (await Notifications.getPermissionsAsync()).status;
  if (status !== "granted" && requestPermission) status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") throw new Error("Permissão de notificações não concedida.");
  return (await Notifications.getExpoPushTokenAsync({ projectId: projectId() })).data;
}
function failure(error: unknown): PushRegistrationResult {
  const reason = error instanceof Error ? error.message : "Não foi possível ativar notificações.";
  if (reason.includes("Permissão")) return { ok: false, kind: "permission", reason };
  if (reason.includes("Configuração ausente")) return { ok: false, kind: "configuration", reason };
  if (reason.includes("getExpoPushToken") || reason.includes("Project") || reason.includes("dispositivo")) return { ok: false, kind: "token", reason };
  return { ok: false, kind: "api", reason };
}
async function register(requestPermission: boolean, generation: number): Promise<PushRegistrationResult> {
  try {
    const token = await expoToken(requestPermission);
    if (generation !== sessionGeneration) return { ok: false, kind: "api", reason: "A sessão foi encerrada antes de concluir o registro." };
    await chatApi.post("/notifications/tokens", { token, platform: Platform.OS as "android" | "ios" });
    if (generation !== sessionGeneration) return { ok: false, kind: "api", reason: "A sessão foi encerrada antes de concluir o registro." };
    registeredToken = token;
    return { ok: true, token };
  } catch (error) { return failure(error); }
}
function once(requestPermission: boolean) {
  const generation = sessionGeneration;
  if (registration?.generation === generation) return registration.promise;
  const promise = register(requestPermission, generation).finally(() => { if (registration?.promise === promise) registration = null; });
  registration = { generation, promise };
  return promise;
}
export const PushNotificationService = {
  isSupported: true,
  requestAndRegister: () => once(true),
  reconcileRegistration: () => once(false),
  cancelPendingRegistration() { sessionGeneration += 1; },
  async unregisterCurrent() { if (registeredToken) try { await timeout(chatApi.delete("/notifications/tokens", { data: { token: registeredToken } })); } catch {} },
  subscribe(onReceive: (notification: Notifications.Notification) => void, onResponse: (notification: Notifications.Notification) => void, onTokenChange?: () => void) {
    const received = Notifications.addNotificationReceivedListener(onReceive);
    const response = Notifications.addNotificationResponseReceivedListener(({ notification }) => onResponse(notification));
    void Notifications.getLastNotificationResponseAsync().then((last) => { if (last?.notification) { onResponse(last.notification); Notifications.clearLastNotificationResponse(); } }).catch(() => {});
    const rolled = Notifications.addPushTokenListener(() => { onTokenChange?.(); });
    return () => { received.remove(); response.remove(); rolled.remove(); };
  },
};
