import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({
  path: path.resolve(__dirname, '../../.env'),
  quiet: true,
});

const Config = {
  port: process.env.PORT,
  env: process.env.NODE_ENV,
  mongodb_uri: process.env.MONGODB_URI,
  Node_ENV: process.env.NODE_ENV || 'development',
  // JWT
  jwt_access_secret: process.env.JWT_ACCESS_SECRET,
  jwt_access_expires_in: process.env.JWT_ACCESS_EXPIRES_IN,
  jwt_refresh_secret: process.env.JWT_REFRESH_SECRET,
  jwt_refresh_expires_in: process.env.JWT_REFRESH_EXPIRES_IN,

  // Redis
  redis_host: process.env.REDIS_HOST,
  redis_port: process.env.REDIS_PORT,
  redis_password: process.env.REDIS_PASSWORD,

  // SMTP
  smtp_host: process.env.SMTP_HOST,
  smtp_user: process.env.SMTP_USER,
  smtp_pass: process.env.SMTP_PASS,

  frontend_url: process.env.FRONTEND_URL,

  image_kit: process.env.IMAGE_KIT || process.env.IMAGEKIT_PRIVATE_KEY,

  razorpay_key_id: process.env.RAZORPAY_KEY_ID,
  razorpay_key_secret: process.env.RAZORPAY_KEY_SECRET || process.env.RAZORPAY_KEY_SECRT,
};

const requiredEnv = [
  ['PORT', Config.port],
  ['MONGODB_URI', Config.mongodb_uri],
  ['JWT_ACCESS_SECRET', Config.jwt_access_secret],
  ['JWT_REFRESH_SECRET', Config.jwt_refresh_secret],
  ['REDIS_HOST', Config.redis_host],
  ['REDIS_PORT', Config.redis_port],
  ['SMTP_HOST', Config.smtp_host],
  ['SMTP_USER', Config.smtp_user],
  ['SMTP_PASS', Config.smtp_pass],
  ['IMAGE_KIT or IMAGEKIT_PRIVATE_KEY', Config.image_kit],
  ['RAZORPAY_KEY_ID', Config.razorpay_key_id],
  ['RAZORPAY_KEY_SECRET', Config.razorpay_key_secret],
];

const missingEnv = requiredEnv
  .filter(([, value]) => typeof value !== 'string' || value.trim() === '')
  .map(([name]) => name);

if (missingEnv.length > 0) {
  throw new Error(
    `[Config] Missing required environment variable(s): ${missingEnv.join(', ')}. ` +
      'Set them in backend/.env before starting the server.',
  );
}

for (const [name, value] of [
  ['PORT', Config.port],
  ['REDIS_PORT', Config.redis_port],
]) {
  const parsedValue = Number(value);
  if (!Number.isInteger(parsedValue) || parsedValue < 1 || parsedValue > 65535) {
    throw new Error(`[Config] ${name} must be an integer between 1 and 65535.`);
  }
  if (name === 'PORT') {
    Config.port = parsedValue;
  } else {
    Config.redis_port = parsedValue;
  }
}

export default Config;
