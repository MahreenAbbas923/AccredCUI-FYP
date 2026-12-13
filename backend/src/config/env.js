import "dotenv/config";

const NODE_ENVIRONMENTS = ["development", "test", "production"];

function readNodeEnv(value = "development") {
  if (!NODE_ENVIRONMENTS.includes(value)) {
    throw new Error(`NODE_ENV must be one of: ${NODE_ENVIRONMENTS.join(", ")}`);
  }
  return value;
}

function readPort(value = "4000") {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535");
  }
  return port;
}

function readDatabaseUrl(value) {
  if (!value || !/^postgres(ql)?:\/\//.test(value)) {
    throw new Error("DATABASE_URL must be a PostgreSQL connection string");
  }
  return value;
}

function readJwtSecret(value) {
  if (!value || value.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters long");
  }
  return value;
}

function readSessionHours(value = "8") {
  const hours = Number(value);
  if (!Number.isInteger(hours) || hours < 1 || hours > 24) {
    throw new Error("SESSION_HOURS must be an integer between 1 and 24");
  }
  return hours;
}

function readRequired(name, value) {
  if (!value || !value.trim()) {
    throw new Error(`${name} is required`);
  }
  return value.trim();
}

function readStorage(source) {
  const endpoint = readRequired("AWS_ENDPOINT_URL_S3", source.AWS_ENDPOINT_URL_S3);
  if (!/^https?:\/\//.test(endpoint)) {
    throw new Error("AWS_ENDPOINT_URL_S3 must be an http(s) URL");
  }
  return {
    endpoint,
    region: readRequired("AWS_REGION", source.AWS_REGION),
    accessKeyId: readRequired("AWS_ACCESS_KEY_ID", source.AWS_ACCESS_KEY_ID),
    secretAccessKey: readRequired("AWS_SECRET_ACCESS_KEY", source.AWS_SECRET_ACCESS_KEY),
    bucket: readRequired("AWS_BUCKET_NAME", source.AWS_BUCKET_NAME),
  };
}

function loadEnv() {
  try {
    const nodeEnv = readNodeEnv(process.env.NODE_ENV);
    return {
      nodeEnv,
      isProduction: nodeEnv === "production",
      port: readPort(process.env.PORT),
      databaseUrl: readDatabaseUrl(process.env.DATABASE_URL),
      corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:3000",
      jwtSecret: readJwtSecret(process.env.JWT_SECRET),
      sessionHours: readSessionHours(process.env.SESSION_HOURS),
      storage: readStorage(process.env),
    };
  } catch (error) {
    console.error(`Invalid environment configuration: ${error.message}`);
    process.exit(1);
  }
}

export const env = Object.freeze(loadEnv());
