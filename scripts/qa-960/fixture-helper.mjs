import { execSync } from "node:child_process";
import crypto from "node:crypto";
import bcrypt from "../../backend/node_modules/bcryptjs/index.js";

export const API_BASE = "http://localhost:4101";
export const WEB_BASE = "http://localhost:3101";

export function sql(query) {
  return execSync('docker exec -i water-tanker-standalone-postgres-1 psql -v ON_ERROR_STOP=1 -U water_tanker -d water_tanker_db', {
    input: query,
    encoding: 'utf8',
  });
}

export function getCounts() {
  const raw = sql(`
    SELECT json_build_object(
      'users', (SELECT count(*) FROM users),
      'customer_profiles', (SELECT count(*) FROM customer_profiles),
      'supplier_profiles', (SELECT count(*) FROM supplier_profiles),
      'tankers', (SELECT count(*) FROM tankers),
      'orders', (SELECT count(*) FROM orders),
      'tanker_requests', (SELECT count(*) FROM tanker_requests),
      'addresses', (SELECT count(*) FROM addresses),
      'notifications', (SELECT count(*) FROM notifications),
      'tanker_approval_history', (SELECT count(*) FROM tanker_approval_history),
      'payments', (SELECT count(*) FROM payments),
      'reviews', (SELECT count(*) FROM reviews),
      'tanker_pricing_rules', (SELECT count(*) FROM tanker_pricing_rules)
    )::text;
  `);
  const lines = raw.trim().split("\n");
  const jsonLine = lines.find(l => l.trim().startsWith("{"));
  return JSON.parse(jsonLine.trim());
}

export const BASELINE = {
  users: 117,
  customer_profiles: 58,
  supplier_profiles: 57,
  tankers: 23,
  orders: 32,
  tanker_requests: 6,
  addresses: 54,
  notifications: 284,
  tanker_approval_history: 9,
  payments: 32,
  reviews: 0,
  tanker_pricing_rules: 1,
};

export class FixtureTracker {
  constructor(runPrefix = "nws960") {
    this.runPrefix = runPrefix;
    this.userIds = new Set();
    this.supplierProfileIds = new Set();
    this.customerProfileIds = new Set();
    this.tankerIds = new Set();
    this.addressIds = new Set();
    this.requestIds = new Set();
    this.bookingGroupIds = new Set();
    this.orderIds = new Set();
    this.paymentIds = new Set();
    this.reviewIds = new Set();
    this.pricingRuleIds = new Set();
    this.notificationIds = new Set();
  }

  trackUser(id) { if (id) this.userIds.add(id); }
  trackSupplier(id) { if (id) this.supplierProfileIds.add(id); }
  trackCustomer(id) { if (id) this.customerProfileIds.add(id); }
  trackTanker(id) { if (id) this.tankerIds.add(id); }
  trackAddress(id) { if (id) this.addressIds.add(id); }
  trackRequest(id) { if (id) this.requestIds.add(id); }
  trackBookingGroup(id) { if (id) this.bookingGroupIds.add(id); }
  trackOrder(id) { if (id) this.orderIds.add(id); }
  trackPayment(id) { if (id) this.paymentIds.add(id); }
  trackReview(id) { if (id) this.reviewIds.add(id); }
  trackPricingRule(id) { if (id) this.pricingRuleIds.add(id); }

  async cleanup() {
    const userList = Array.from(this.userIds).map(id => `'${id}'`).join(",");
    const supplierList = Array.from(this.supplierProfileIds).map(id => `'${id}'`).join(",");
    const customerList = Array.from(this.customerProfileIds).map(id => `'${id}'`).join(",");
    const tankerList = Array.from(this.tankerIds).map(id => `'${id}'`).join(",");
    const addressList = Array.from(this.addressIds).map(id => `'${id}'`).join(",");
    const requestList = Array.from(this.requestIds).map(id => `'${id}'`).join(",");
    const groupList = Array.from(this.bookingGroupIds).map(id => `'${id}'`).join(",");
    const orderList = Array.from(this.orderIds).map(id => `'${id}'`).join(",");
    const ruleList = Array.from(this.pricingRuleIds).map(id => `'${id}'`).join(",");

    const queries = ["BEGIN;"];

    if (tankerList || userList) {
      queries.push(`ALTER TABLE tanker_approval_history DISABLE TRIGGER tanker_approval_history_append_only;`);
      if (tankerList && userList) {
        queries.push(`DELETE FROM tanker_approval_history WHERE "tankerId" IN (${tankerList}) OR "actorUserId" IN (${userList});`);
      } else if (tankerList) {
        queries.push(`DELETE FROM tanker_approval_history WHERE "tankerId" IN (${tankerList});`);
      } else if (userList) {
        queries.push(`DELETE FROM tanker_approval_history WHERE "actorUserId" IN (${userList});`);
      }
      queries.push(`ALTER TABLE tanker_approval_history ENABLE TRIGGER tanker_approval_history_append_only;`);
    }

    if (ruleList) {
      queries.push(`DELETE FROM tanker_pricing_rule_history WHERE "pricingRuleId" IN (${ruleList});`);
      queries.push(`DELETE FROM tanker_pricing_rules WHERE "id" IN (${ruleList});`);
    }

    if (orderList || userList) {
      if (orderList) {
        queries.push(`DELETE FROM reviews WHERE "orderId" IN (${orderList});`);
        queries.push(`DELETE FROM order_live_locations WHERE "orderId" IN (${orderList});`);
        queries.push(`DELETE FROM order_status_history WHERE "orderId" IN (${orderList});`);
        queries.push(`DELETE FROM payments WHERE "orderId" IN (${orderList});`);
        queries.push(`DELETE FROM orders WHERE "id" IN (${orderList});`);
      }
    }

    if (requestList || groupList || supplierList) {
      if (requestList) {
        queries.push(`DELETE FROM tanker_request_supplier_decisions WHERE "requestId" IN (${requestList});`);
        queries.push(`DELETE FROM tanker_request_offers WHERE "requestId" IN (${requestList});`);
        queries.push(`DELETE FROM tanker_requests WHERE "id" IN (${requestList});`);
      }
      if (groupList) {
        queries.push(`DELETE FROM tanker_requests WHERE "bookingGroupId" IN (${groupList});`);
        queries.push(`DELETE FROM tanker_booking_groups WHERE "id" IN (${groupList});`);
      }
      if (supplierList) {
        queries.push(`DELETE FROM tanker_request_supplier_decisions WHERE "supplierId" IN (${supplierList});`);
        queries.push(`DELETE FROM tanker_request_offers WHERE "supplierId" IN (${supplierList});`);
      }
    }

    if (userList) {
      queries.push(`DELETE FROM notifications WHERE "userId" IN (${userList});`);
    }

    if (tankerList) {
      queries.push(`DELETE FROM tanker_photos WHERE "tankerId" IN (${tankerList});`);
      queries.push(`DELETE FROM tankers WHERE "id" IN (${tankerList});`);
    }

    if (addressList) {
      queries.push(`DELETE FROM addresses WHERE "id" IN (${addressList});`);
    }

    if (customerList) {
      queries.push(`DELETE FROM delivery_schedules WHERE "customerId" IN (${customerList});`);
      queries.push(`DELETE FROM customer_profiles WHERE "id" IN (${customerList});`);
    }

    if (supplierList) {
      queries.push(`DELETE FROM supplier_profiles WHERE "id" IN (${supplierList});`);
    }

    if (userList) {
      queries.push(`DELETE FROM users WHERE "id" IN (${userList});`);
    }

    queries.push("COMMIT;");
    
    if (queries.length > 2) {
      sql(queries.join("\n"));
    }

    this.userIds.clear();
    this.supplierProfileIds.clear();
    this.customerProfileIds.clear();
    this.tankerIds.clear();
    this.addressIds.clear();
    this.requestIds.clear();
    this.bookingGroupIds.clear();
    this.orderIds.clear();
    this.paymentIds.clear();
    this.reviewIds.clear();
    this.pricingRuleIds.clear();
    this.notificationIds.clear();
  }
}
