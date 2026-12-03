// The tools project (tests and suites) does not include `src/actioncable.d.ts`, so it gets the
// same declaration here. Keep the two files the same.
declare module '@rails/actioncable' {
  export function createConsumer(url?: string): unknown
}
