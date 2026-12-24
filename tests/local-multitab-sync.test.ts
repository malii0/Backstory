import test from "node:test";
import assert from "node:assert/strict";
import {
  mergeExternalLocalLogs,
  notifyLocalLogsChanged,
  subscribeLocalLogsChanged,
  type BroadcastChannelLike,
} from "@/lib/localSyncChannel";
import type { LogMetadata } from "@/lib/types";

class FakeBroadcastHub {
  private channels = new Map<string, Set<FakeBroadcastChannel>>();

  createChannel = (name: string): BroadcastChannelLike => {
    const ch = new FakeBroadcastChannel(this, name);
    if (!this.channels.has(name)) {
      this.channels.set(name, new Set());
    }
    this.channels.get(name)!.add(ch);
    return ch;
  };

  dispatch(name: string, sender: FakeBroadcastChannel, data: unknown) {
    const peers = this.channels.get(name);
    if (!peers) return;
    for (const peer of peers) {
      if (peer !== sender && !peer.closed) {
        peer.deliver(data);
      }
    }
  }

  remove(name: string, ch: FakeBroadcastChannel) {
    this.channels.get(name)?.delete(ch);
  }
}

class FakeBroadcastChannel implements BroadcastChannelLike {
  closed = false;
  private listeners = new Set<(event: { data: unknown }) => void>();
  private hub: FakeBroadcastHub;
  private name: string;

  constructor(hub: FakeBroadcastHub, name: string) {
    this.hub = hub;
    this.name = name;
  }

  postMessage(message: unknown): void {
    if (this.closed) return;
    this.hub.dispatch(this.name, this, message);
  }

  addEventListener(
    _type: "message",
    listener: (event: { data: unknown }) => void,
  ): void {
    this.listeners.add(listener);
  }

  removeEventListener(
    _type: "message",
    listener: (event: { data: unknown }) => void,
  ): void {
    this.listeners.delete(listener);
  }

  deliver(data: unknown) {
    for (const listener of this.listeners) {
      listener({ data });
    }
  }

  close(): void {
    this.closed = true;
    this.listeners.clear();
    this.hub.remove(this.name, this);
  }
}

function makeLog(id: number, title: string, rating: number): LogMetadata {
  return {
    isCompleted: true,
    isWatchlist: false,
    rating,
    watchCount: 1,
    runtime: 120,
    updatedAt: 1_700_000_000_000,
    itemData: {
      id,
      media_type: "movie",
      title,
    },
  };
}

test("local multi-tab sync notifies peer tabs, ignores self, and unsubscribes cleanly", () => {
  const hub = new FakeBroadcastHub();
  let tab1Reloads = 0;
  let tab2Reloads = 0;

  const unsub1 = subscribeLocalLogsChanged(
    "tab-1",
    () => {
      tab1Reloads += 1;
    },
    hub.createChannel,
  );
  const unsub2 = subscribeLocalLogsChanged(
    "tab-2",
    () => {
      tab2Reloads += 1;
    },
    hub.createChannel,
  );

  // Tab 1 writes to IndexedDB and notifies peers
  const sent = notifyLocalLogsChanged("tab-1", hub.createChannel);
  assert.equal(sent, true);
  assert.equal(tab1Reloads, 0);
  assert.equal(tab2Reloads, 1);

  // Unsubscribe Tab 2 and verify no further reloads happen
  unsub2();
  notifyLocalLogsChanged("tab-1", hub.createChannel);
  assert.equal(tab2Reloads, 1);

  unsub1();
});

test("mergeExternalLocalLogs adopts peer tab writes while preserving local in-flight edits", () => {
  // Shared IndexedDB now has movie_1 (written by Tab 1) and older movie_2
  const freshDbLogs: Record<string, LogMetadata> = {
    movie_1: makeLog(1, "Added in Tab 1", 9),
    movie_2: makeLog(2, "Old Rating", 6),
  };

  // Tab 2 did not have movie_1 yet, is currently saving a new rating for movie_2,
  // and is currently deleting movie_3 (in-flight write queue)
  const tab2Logs: Record<string, LogMetadata> = {
    movie_2: makeLog(2, "Updated in Tab 2", 10),
  };
  const protectedKeys = new Set(["movie_2", "movie_3"]);

  const merged = mergeExternalLocalLogs(freshDbLogs, tab2Logs, protectedKeys);

  // Tab 1's new movie_1 is synced into Tab 2 (prevents Tab 2 from overwriting it later)
  assert.equal(merged.movie_1?.itemData?.title, "Added in Tab 1");
  assert.equal(merged.movie_1?.rating, 9);

  // Tab 2's in-flight edit to movie_2 is preserved
  assert.equal(merged.movie_2?.rating, 10);

  // Tab 2's in-flight deletion of movie_3 stays deleted
  assert.equal(merged.movie_3, undefined);
});

test("local multi-tab sync degrades gracefully when BroadcastChannel is unavailable", () => {
  const noChannel = () => null;
  assert.equal(notifyLocalLogsChanged("tab-1", noChannel), false);
  const unsub = subscribeLocalLogsChanged("tab-1", () => {}, noChannel);
  assert.doesNotThrow(() => unsub());
});
