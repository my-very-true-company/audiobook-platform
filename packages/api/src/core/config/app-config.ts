/**
 * Typed view over the environment. Every adapter choice is explicit so mock
 * and live infrastructure can be mixed (e.g. Postgres + simulated payments on
 * a staging server).
 */
export type DataSourceKind = 'mock' | 'postgres';

const str = (key: string, fallback = ''): string => process.env[key] ?? fallback;
const int = (key: string, fallback: number): number => {
  const v = Number(process.env[key]);
  return Number.isFinite(v) && process.env[key] !== '' ? v : fallback;
};
const bool = (key: string, fallback: boolean): boolean =>
  process.env[key] === undefined || process.env[key] === ''
    ? fallback
    : process.env[key] === 'true';

export const appConfig = () => {
  const dataSource = (str('DATA_SOURCE', 'mock') as DataSourceKind) ?? 'mock';
  const isMock = dataSource === 'mock';
  return {
    env: str('NODE_ENV', 'development'),
    isProduction: str('NODE_ENV') === 'production',
    port: int('PORT', 3003),
    webOrigin: str('WEB_ORIGIN', 'http://localhost:3000'),
    publicApiUrl: str('PUBLIC_API_URL', 'http://localhost:3003'),
    dataSource,
    isMock,
    db: {
      host: str('DB_HOST', 'localhost'),
      port: int('DB_PORT', 5432),
      user: str('DB_USER'),
      password: str('DB_PASSWORD'),
      name: str('DB_NAME', 'nava'),
      synchronize: bool('DB_SYNCHRONIZE', isMock),
      logging: bool('DB_LOGGING', false),
      sqljsLocation: str('SQLJS_LOCATION'),
    },
    jwt: {
      secret: str('JWT_SECRET', 'dev-access-secret'),
      refreshSecret: str('JWT_REFRESH_SECRET', 'dev-refresh-secret'),
      accessTtlSeconds: int('JWT_ACCESS_TTL', 15 * 60),
      refreshTtlSeconds: int('JWT_REFRESH_TTL', 30 * 24 * 3600),
    },
    media: {
      signingSecret: str('MEDIA_SIGNING_SECRET', 'dev-media-secret'),
      grantTtlSeconds: int('MEDIA_GRANT_TTL', 15 * 60),
    },
    storage: {
      driver: str('STORAGE_DRIVER', isMock ? 'local' : 'minio') as 'local' | 'minio',
      localDir: str('LOCAL_STORAGE_DIR', '.data/storage'),
      stagingDir: str('UPLOAD_STAGING_DIR', '.data/uploads'),
      minio: {
        endPoint: str('MINIO_ENDPOINT', 'localhost'),
        port: int('MINIO_PORT', 9000),
        useSSL: bool('MINIO_USE_SSL', false),
        accessKey: str('MINIO_ACCESS_KEY'),
        secretKey: str('MINIO_SECRET_KEY'),
        bucket: str('MINIO_BUCKET', 'nava-audio'),
      },
    },
    payment: {
      gateway: str('PAYMENT_GATEWAY', isMock ? 'mock' : 'zarinpal') as 'mock' | 'zarinpal',
      feeBps: int('PAYMENT_FEE_BPS', 100),
      zarinpal: {
        merchantId: str('ZARINPAL_MERCHANT_ID'),
        sandbox: bool('ZARINPAL_SANDBOX', false),
      },
    },
    audio: {
      processor: str('AUDIO_PROCESSOR', isMock ? 'simulated' : 'ffmpeg') as 'simulated' | 'ffmpeg',
      ffmpegPath: str('FFMPEG_PATH', 'ffmpeg'),
      ffprobePath: str('FFPROBE_PATH', 'ffprobe'),
    },
    sms: {
      provider: str('SMS_PROVIDER', isMock ? 'console' : 'kavenegar') as 'console' | 'kavenegar',
      kavenegarApiKey: str('KAVENEGAR_API_KEY'),
      kavenegarTemplate: str('KAVENEGAR_OTP_TEMPLATE', 'nava-otp'),
      devOtpCode: str('DEV_OTP_CODE', '11111'),
    },
  };
};

export type AppConfig = ReturnType<typeof appConfig>;
export const APP_CONFIG = 'APP_CONFIG';
