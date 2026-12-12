/** O eroare cu cod HTTP; error handler-ul din index.js o transformă în { error, ...extra }. */
export const httpError = (status, message, extra = {}) => Object.assign(new Error(message), { status, extra });
