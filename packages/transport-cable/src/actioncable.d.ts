// @rails/actioncable ships no types. The transport needs only `createConsumer`, and it types
// the consumer with its own CableConsumer interface.
declare module '@rails/actioncable' {
  export function createConsumer(url?: string): unknown
}
