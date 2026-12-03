// The error of an adapter that supports the Yjs engine only (ADR 0002).

/** The error for a document of an engine that the adapter does not support. */
export class EngineError extends Error {
  constructor(
    readonly adapter: string,
    readonly engine: string,
  ) {
    super(
      `The ${adapter} adapter supports the Yjs engine only. ` +
        `This document uses the "${engine}" engine.`,
    )
    this.name = 'EngineError'
  }
}
