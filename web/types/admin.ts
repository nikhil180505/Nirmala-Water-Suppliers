export interface DashboardStats {
  totalCustomers: number;
  totalSuppliers: number;
  totalTankers: number;
  activeOrders: number;
  completedOrders: number;
  revenue: number;
  pendingApprovals: {
    suppliers: number;
    tankers: number;
  };
}

export interface AdminCustomer {
  id: string;
  name: string;
  premiumPaymentTermDays: number | null;
  premiumCreditLimit?: string | number | null;
  premiumBookingsSuspended?: boolean;
  createdAt: string;
  user: {
    id: string;
    email: string | null;
    phone: string | null;
    status: "ACTIVE" | "SUSPENDED";
  };
}

export type PremiumFinancialStatus = "CURRENT" | "DUE SOON" | "OVERDUE" | "PARTIALLY PAID" | "PAID";

export interface PremiumReceivableSummary {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  premiumPaymentTermDays: number | null;
  premiumCreditLimit: number | null;
  premiumBookingsSuspended: boolean;
  tankersReceived: number;
  quantityLiters: number;
  totalAmount: number;
  amountPaid: number;
  outstanding: number;
  overdue: number;
  nextDueAt: string | null;
  paymentStatus: PremiumFinancialStatus;
}

export interface PremiumCustomerLedger {
  customer: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    premiumPaymentTermDays: number | null;
    premiumCreditLimit: number | null;
    premiumBookingsSuspended: boolean;
  };
  summary: Omit<PremiumReceivableSummary, "id" | "name" | "phone" | "email" | "premiumPaymentTermDays" | "premiumCreditLimit" | "premiumBookingsSuspended">;
  charges: Array<{
    id: string;
    orderId: string;
    orderNumber: string;
    tankerRegistration: string;
    deliveredAt: string;
    tankerCount: number;
    quantityLiters: number;
    unitPrice: number;
    totalAmount: number;
    amountPaid: number;
    outstanding: number;
    dueAt: string;
    invoice: { id: string; invoiceNumber: string } | null;
  }>;
  payments: Array<{
    id: string;
    amount: number;
    paymentDate: string;
    method: "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE" | "OTHER";
    referenceId: string | null;
    notes: string | null;
    recordedBy: string;
    invoices: Array<{ id: string; invoiceNumber: string }>;
  }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    periodStart: string;
    periodEnd: string;
    issuedAt: string;
    state: "DRAFT" | "ISSUED" | "VOID";
    totalAmount: number;
    amountPaid: number;
    outstanding: number;
    overdue: number;
    dueAt: string | null;
    paymentStatus: PremiumFinancialStatus;
  }>;
}

export interface PremiumPaymentInput {
  amount: number;
  method: "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE" | "OTHER";
  paymentDate?: string;
  referenceId?: string;
  notes?: string;
  invoiceIds?: string[];
}

export interface DeliveryCapacityConfig {
  id?: string;
  tankerCapacityLiters: number;
  dailyTripsPerTanker: number;
  planningWindowDays: number;
  activeTankers?: number;
  totalCapacity?: number | null;
  committedCapacity?: number | null;
  remainingCapacity?: number | null;
}

export interface AdminSafeUser {
  id: string;
  email: string | null;
  phone: string | null;
  role: "CUSTOMER" | "SUPPLIER" | "ADMIN";
  status: "ACTIVE" | "SUSPENDED";
}
