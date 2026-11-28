# Build fixes in v3

- Added `@types/bcryptjs` so the TypeScript backend build can compile.
- Added OpenSSL to backend Alpine stages so Prisma does not fall back to an unsupported OpenSSL target.
- The previous v2 changes remain included.

Run:
```powershell
docker compose down
docker compose up --build
```


## v4 web build fix
The web Docker build installs Alpine libc6-compat so Next.js SWC can load the Linux x64 native binary on Alpine.
