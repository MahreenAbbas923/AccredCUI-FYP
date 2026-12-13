export const AUTH_COOKIE_NAME = "accredcui_session";
export const BCRYPT_ROUNDS = 12;
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;
export const TEMPORARY_PASSWORD_HOURS = 72;
export const RESET_REQUEST_WINDOW_DAYS = 7;
export const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,128}$/;
export const PASSWORD_RULE_MESSAGE =
  "Password must be at least 12 characters and include uppercase and lowercase letters, a number and a symbol";
export const INSTITUTIONAL_EMAIL = /^[a-z0-9._%+-]+@comsats\.edu\.pk$/;
