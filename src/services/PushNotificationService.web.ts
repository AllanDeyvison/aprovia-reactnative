export const PushNotificationService = {
  isSupported: false,
  async requestAndRegister() { return { ok: false as const, kind: "unsupported" as const, reason: "Notificações push não estão disponíveis na web." }; },
  async reconcileRegistration() { return { ok: false as const, kind: "unsupported" as const, reason: "Notificações push não estão disponíveis na web." }; },
  cancelPendingRegistration() {},
  async unregisterCurrent() {},
  subscribe() { return () => {}; },
};
