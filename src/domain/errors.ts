// Invalid tool input, found before any Cookidoo call. The message goes back to Claude.
export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}
