# Security and data protection

## Controls observed in source

- Passwords are hashed with bcryptjs; plaintext passwords are not stored.
- Access/refresh JWT secrets are required at startup and validated for minimum length. Refresh/session values are delivered by cookies; production cookie settings must be HTTPS/Secure.
- Authentication middleware and role guards protect customer, supplier, and admin routes.
- Zod validates request payloads/parameters; Prisma parameterizes SQL operations.
- Ownership checks scope addresses, orders, offers, and supplier mutations. Customer request output suppresses unrelated suppliers' contact fields.
- Helmet, configured CORS, request rate limits, and stricter IP+email authentication throttling are installed.
- Status/payment transitions use conditional writes and/or transactions to reduce race/duplicate operations; order status history records actor and transition.
- `.env`/local environment files and generated artifacts are ignored by Git. Use deployment secret stores, never frontend `NEXT_PUBLIC_*`, for secrets.

## Required production review

- Configure HTTPS, `Secure`, `HttpOnly`, appropriate `SameSite`, exact allowed origins, and proxy trust only for the actual proxy topology. Review CSRF risk for cookie-authenticated state changes.
- Rotate secrets securely and invalidate sessions when rotating. Do not log tokens, passwords, full payment data, or unnecessary precise location.
- Cloudinary upload validation currently trusts browser-declared MIME and uses a 5 MB limit; harden with server-side file signature validation before public uploads.
- No persistent audit log exists for every admin/financial action beyond order status history; add immutable admin audit events before regulated financial operations.
- Ensure production DB has TLS, least-privilege credentials, automated encrypted backups, restore drills, connection limits/pooling, and private network access.
- Set `TRUST_PROXY` only according to the hosting proxy hop count. Incorrect values can permit spoofed IP/rate-limit bypass.
- Confirm security advisories and upgrade the inherited Next.js dependency before public production launch.

No penetration test or production security certification has been performed for this workspace.

