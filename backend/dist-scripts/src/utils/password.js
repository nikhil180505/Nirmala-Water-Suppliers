"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.hashPassword = hashPassword;
exports.comparePassword = comparePassword;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
// 12 rounds is a reasonable balance of security vs. hashing latency for an
// MVP running on ordinary hardware. Revisit upward as hardware improves.
const SALT_ROUNDS = 12;
function hashPassword(plainPassword) {
    return bcryptjs_1.default.hash(plainPassword, SALT_ROUNDS);
}
function comparePassword(plainPassword, passwordHash) {
    return bcryptjs_1.default.compare(plainPassword, passwordHash);
}
