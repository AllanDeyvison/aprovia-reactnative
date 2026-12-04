export type PushRegistrationResult =
  | { ok: true; token: string }
  | { ok: false; kind: "unsupported" | "permission" | "configuration" | "token" | "api"; reason: string };
export declare const PushNotificationService: {
  isSupported: boolean;
  requestAndRegister(): Promise<PushRegistrationResult>;
  reconcileRegistration(): Promise<PushRegistrationResult>;
  cancelPendingRegistration(): void;
  unregisterCurrent(): Promise<void>;
  subscribe(onReceive: (notification: any) => void, onResponse: (notification: any) => void, onTokenChange?: () => void): () => void;
};
