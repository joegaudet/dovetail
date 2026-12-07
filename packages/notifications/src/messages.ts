import type { Message } from './message.ts'

/**
 * Every string that `@dovetail-ts/notifications` shows, in English, in the msgid shape. A
 * translator (`translator:main`) changes them.
 */
export const messages = {
  inboxLabel: { id: 'dovetail.inbox.label', message: 'Inbox' },
  inboxTitle: { id: 'dovetail.inbox.title', message: 'Inbox' },
  inboxMarkAllRead: { id: 'dovetail.inbox.markAllRead', message: 'Mark all as read' },
  inboxUnreadStatus: {
    id: 'dovetail.inbox.unreadStatus',
    message: '{count} unread notifications',
    description: 'Read by a screen reader when the unread count changes.',
  },
  inboxNoUnread: { id: 'dovetail.inbox.noUnread', message: 'No unread notifications' },
  inboxError: { id: 'dovetail.inbox.error', message: 'The inbox could not reach the server.' },
  inboxRetry: { id: 'dovetail.inbox.retry', message: 'Retry' },
  inboxUnreadTab: { id: 'dovetail.inbox.unreadTab', message: 'Unread' },
  inboxAllTab: { id: 'dovetail.inbox.allTab', message: 'All' },
  inboxListLabel: { id: 'dovetail.inbox.listLabel', message: 'Notifications' },
  inboxUnreadItem: {
    id: 'dovetail.inbox.unreadItem',
    message: 'Unread.',
    description: 'Hidden text before the time of an unread notification, for a screen reader.',
  },
  inboxMarkRead: { id: 'dovetail.inbox.markRead', message: 'Mark as read' },
  inboxMarkReadLabel: { id: 'dovetail.inbox.markReadLabel', message: 'Mark as read: {text}' },
  inboxArchive: { id: 'dovetail.inbox.archive', message: 'Archive' },
  inboxArchiveLabel: { id: 'dovetail.inbox.archiveLabel', message: 'Archive: {text}' },
  inboxLoadMore: { id: 'dovetail.inbox.loadMore', message: 'Load more' },
  inboxCaughtUp: { id: 'dovetail.inbox.caughtUp', message: 'You are all caught up.' },
  inboxEmpty: { id: 'dovetail.inbox.empty', message: 'No notifications yet.' },
  inboxButtonText: { id: 'dovetail.inbox-button.text', message: 'Inbox' },
  inboxButtonUnread: { id: 'dovetail.inbox-button.unread', message: 'Inbox, {count} unread' },
  inboxButtonEmpty: {
    id: 'dovetail.inbox-button.empty',
    message: 'Inbox, no unread notifications',
  },
  activityLabel: { id: 'dovetail.activity.label', message: 'Activity' },
  activityEmpty: { id: 'dovetail.activity.empty', message: 'No activity yet.' },
  activityLoadOlder: { id: 'dovetail.activity.loadOlder', message: 'Load older' },
  toastOffline: {
    id: 'dovetail.toast.offline',
    message: 'You are offline. Your changes will sync when you are back online.',
  },
  toastOnline: { id: 'dovetail.toast.online', message: 'You are back online.' },
  toastRollback: {
    id: 'dovetail.toast.rollback',
    message: 'A change was rejected and rolled back.',
  },
  toastDeadLetter: { id: 'dovetail.toast.deadLetter', message: 'A change could not be saved.' },
} satisfies Record<string, Message>
