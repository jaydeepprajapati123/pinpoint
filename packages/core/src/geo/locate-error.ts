/** The device couldn't say where you are; the message says why, and what to do about it. */
export class LocateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LocateError";
  }
}
