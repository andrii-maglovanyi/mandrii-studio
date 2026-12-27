export interface NewContactMessage {
  name: string;
  email: string;
  message: string;
}

export type NotificationKind = 'email' | 'telegram';

/** Where contact messages live. The route sees only this interface. */
export interface ContactStore {
  /** Inserts and commits the message; resolves with its id. */
  create(message: NewContactMessage): Promise<{ id: string }>;
  /** Records that a notification was confirmed; a time already set stays. */
  markSent(id: string, kind: NotificationKind): Promise<void>;
}

/** What the cleanup job needs. Apart from ContactStore, which the route and notifications use. */
export interface ExpiredMessageStore {
  /** Deletes every message whose `delete_after` has passed; resolves with how many. */
  deleteExpired(): Promise<number>;
}
