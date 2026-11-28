"use strict";
// One-off CLI script to create an ADMIN user. Admin accounts are
// deliberately excluded from public registration (see
// src/validators/auth.validators.ts — only CUSTOMER/SUPPLIER are allowed
// there), so this script is the supported way to create the first one.
//
// Usage (prefer protected process environment variables):
//   BOOTSTRAP_ADMIN_PHONE=+919876543210 BOOTSTRAP_ADMIN_PASSWORD=... npm run create-admin
Object.defineProperty(exports, "__esModule", { value: true });
exports.createAdminAccount = createAdminAccount;
const prisma_1 = require("../src/config/prisma");
const password_1 = require("../src/utils/password");
const phone_1 = require("../src/utils/phone");
function getArg(name) {
    const prefix = `--${name}=`;
    const found = process.argv.find((a) => a.startsWith(prefix));
    return found?.slice(prefix.length);
}
async function createAdminAccount(phoneInput, password) {
    const phone = (0, phone_1.normalizePhoneNumber)(phoneInput);
    if (!phone)
        throw new Error("Enter a valid administrator phone number.");
    if (password.length < 8 || password.length > 72) {
        throw new Error("Password must be between 8 and 72 characters.");
    }
    const existing = await prisma_1.prisma.user.findUnique({ where: { phone } });
    if (existing)
        throw new Error("An account with this phone number already exists.");
    const passwordHash = await (0, password_1.hashPassword)(password);
    try {
        return await prisma_1.prisma.user.create({
            data: { email: null, phone, passwordHash, role: "ADMIN" },
            select: { id: true, role: true },
        });
    }
    catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
            throw new Error("An account with this phone number already exists.");
        }
        throw error;
    }
}
async function main() {
    const phone = getArg("phone") ?? process.env.BOOTSTRAP_ADMIN_PHONE;
    const password = getArg("password") ?? process.env.BOOTSTRAP_ADMIN_PASSWORD;
    if (!phone || !password) {
        console.error("Set BOOTSTRAP_ADMIN_PHONE and BOOTSTRAP_ADMIN_PASSWORD, or pass --phone and --password.");
        process.exit(1);
    }
    const admin = await createAdminAccount(phone, password);
    console.log(`Admin user created with role ${admin.role} (id: ${admin.id}).`);
}
if (require.main === module) {
    main()
        .catch((err) => {
        console.error(err instanceof Error ? err.message : "Admin bootstrap failed.");
        process.exitCode = 1;
    })
        .finally(async () => {
        await prisma_1.prisma.$disconnect();
    });
}
