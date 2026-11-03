# Object storage (MinIO)

Nava stores protected audio in an S3-compatible bucket. In development that is MinIO; the API creates the bucket on boot.

## Quick start

1. Copy root env if needed: `.env.example` → `.env` (Compose credentials).
2. Align API client keys in `packages/api/.env.development` with `MINIO_ROOT_*` (`ACCESS_KEY` = root user, `SECRET_KEY` = root password).
3. Start MinIO:
   - Full stack: `yarn infra` (Postgres + MinIO as `nava-postgres` / `nava-minio`)
   - MinIO only: `yarn minio`
4. Restart the API. Boot log should include `storage: minio` and `[MinioStorage] ready — bucket: nava-audio`.

Console: http://localhost:9001 (same root user/password).

## Ports

Default host ports are `9000` (S3 API) and `9001` (console). If another MinIO (e.g. data-hot’s `minio` container) already binds those ports, either reuse it with matching credentials and `MINIO_BUCKET=nava-audio`, or stop it before `yarn minio`.

Bucket stays private. Playback uses short-lived presigned GET URLs (see `media/stream`).

## Layout

Upload flow stages chunks under `UPLOAD_STAGING_DIR`, then `ObjectStorage.put` writes keys like:

`assets/<kind>/<assetId>/original`

Images (avatars, book covers) use multipart `POST /media/images` and keys like:

`images/<kind>/<assetId>/original`

Public delivery: `GET /media/images/:id` (presigned redirect or byte stream). Playback audio prefers a short-lived presigned GET URL when the driver is MinIO.
