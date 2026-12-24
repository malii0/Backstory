import type { LogMetadata } from "./types";

const LOCAL_SYNC_CHANNEL_NAME = "backstory_local_logs_sync";

export interface LocalSyncMessage {
  type: "local_logs_updated";
  senderId: string;
  updatedAt: number;
}

export interface BroadcastChannelLike {
  postMessage(message: unknown): void;
  addEventListener(
    type: "message",
    listener: (event: { data: unknown }) => void,
  ): void;
  removeEventListener(
    type: "message",
    listener: (event: { data: unknown }) => void,
  ): void;
  close(): void;
}

export type ChannelFactory = (name: string) => BroadcastChannelLike | null;

function createDefaultChannel(name: string): BroadcastChannelLike | null {
  if (
    typeof window === "undefined" ||
    typeof window.BroadcastChannel === "undefined"
  ) {
    return null;
  }
  try {
    return new window.BroadcastChannel(name);
  } catch {
    return null;
  }
}

export function createTabId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `tab_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function notifyLocalLogsChanged(
  senderId: string,
  channelFactory: ChannelFactory = createDefaultChannel,
): boolean {
  const channel = channelFactory(LOCAL_SYNC_CHANNEL_NAME);
  if (!channel) return false;
  try {
    const message: LocalSyncMessage = {
      type: "local_logs_updated",
      senderId,
      updatedAt: Date.now(),
    };
    channel.postMessage(message);
    return true;
  } catch {
    return false;
  } finally {
    try {
      channel.close();
    } catch {}
  }
}

export function subscribeLocalLogsChanged(
  tabId: string,
  onExternalChange: () => void,
  channelFactory: ChannelFactory = createDefaultChannel,
): () => void {
  const channel = channelFactory(LOCAL_SYNC_CHANNEL_NAME);
  if (!channel) return () => {};

  const handleMessage = (event: { data: unknown }) => {
    const data = event.data as Partial<LocalSyncMessage> | null | undefined;
    if (
      data &&
      data.type === "local_logs_updated" &&
      typeof data.senderId === "string" &&
      data.senderId !== tabId
    ) {
      onExternalChange();
    }
  };

  channel.addEventListener("message", handleMessage);

  return () => {
    try {
      channel.removeEventListener("message", handleMessage);
      channel.close();
    } catch {}
  };
}

export function mergeExternalLocalLogs(
  freshDbLogs: Record<string, LogMetadata>,
  currentLogs: Record<string, LogMetadata>,
  protectedKeys: ReadonlySet<string>,
): Record<string, LogMetadata> {
  const merged: Record<string, LogMetadata> = { ...freshDbLogs };
  for (const key of protectedKeys) {
    if (Object.prototype.hasOwnProperty.call(currentLogs, key)) {
      merged[key] = currentLogs[key];
    } else {
      delete merged[key];
    }
  }
  return merged;
}
