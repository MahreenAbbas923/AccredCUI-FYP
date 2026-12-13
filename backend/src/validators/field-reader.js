import { INSTITUTIONAL_EMAIL, PASSWORD_RULE, PASSWORD_RULE_MESSAGE } from "../config/security.js";
import { createHttpError } from "../utils/http-error.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isBlank(value) {
  return value === undefined || value === null || (typeof value === "string" && value.trim() === "");
}

export function createFieldReader(source) {
  const input = source && typeof source === "object" ? source : {};
  const errors = {};

  function fail(field, message) {
    errors[field] ??= message;
    return undefined;
  }

  function read(field, required, label, parse) {
    const value = input[field];
    if (isBlank(value)) {
      return required ? fail(field, `${label} is required`) : undefined;
    }
    return parse(value);
  }

  return {
    has: (field) => Object.hasOwn(input, field),
    fail,
    text(field, { label = field, required = true, max = 150 } = {}) {
      return read(field, required, label, (value) => {
        if (typeof value !== "string") return fail(field, `${label} must be text`);
        const text = value.trim().replace(/\s+/g, " ");
        return text.length > max ? fail(field, `${label} must be at most ${max} characters`) : text;
      });
    },
    email(field, { label = "Email" } = {}) {
      return read(field, true, label, (value) => {
        const email = String(value).trim().toLowerCase();
        return INSTITUTIONAL_EMAIL.test(email) ? email : fail(field, "Use an institutional @comsats.edu.pk email");
      });
    },
    uuid(field, { label = field, required = true } = {}) {
      return read(field, required, label, (value) => (UUID_PATTERN.test(String(value)) ? String(value) : fail(field, `${label} is invalid`)));
    },
    date(field, { label = field, required = true } = {}) {
      return read(field, required, label, (value) => {
        const date = new Date(`${value}T00:00:00.000Z`);
        return DATE_PATTERN.test(String(value)) && !Number.isNaN(date.getTime()) ? date : fail(field, `${label} must be a valid date`);
      });
    },
    oneOf(field, allowedValues, { label = field, required = true } = {}) {
      return read(field, required, label, (value) => (allowedValues.includes(value) ? value : fail(field, `${label} is invalid`)));
    },
    boolean(field, { defaultValue = false } = {}) {
      const value = input[field];
      if (value === undefined) return defaultValue;
      return typeof value === "boolean" ? value : fail(field, `${field} must be true or false`);
    },
    password(field, { label = "Password" } = {}) {
      return read(field, true, label, (value) =>
        typeof value === "string" && PASSWORD_RULE.test(value) ? value : fail(field, PASSWORD_RULE_MESSAGE),
      );
    },
    rawString(field, { label = field } = {}) {
      return read(field, true, label, (value) => (typeof value === "string" ? value : fail(field, `${label} is invalid`)));
    },
    result(value) {
      if (Object.keys(errors).length > 0) {
        throw createHttpError(400, "Please correct the highlighted fields", { fields: errors });
      }
      return value;
    },
  };
}
