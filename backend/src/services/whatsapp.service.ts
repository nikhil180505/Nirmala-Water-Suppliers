import { logger } from "../utils/logger";
import { AppError } from "../utils/AppError";

export type WhatsAppProvider = "twilio" | "meta" | "mock" | "none";

export interface WhatsAppSendResult {
  success: boolean;
  messageId?: string;
  provider: WhatsAppProvider;
}

export interface MockWhatsAppMessage {
  to: string;
  body: string;
  otp: string;
  timestamp: Date;
}

// Memory store for test environments only
const mockMessages: MockWhatsAppMessage[] = [];

export const whatsappService = {
  getProvider(): WhatsAppProvider {
    if (process.env.NODE_ENV === "test" || process.env.ENABLE_MOCK_WHATSAPP === "true") {
      return "mock";
    }
    if (
      process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_WHATSAPP_NUMBER
    ) {
      return "twilio";
    }
    if (process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
      return "meta";
    }
    return "none";
  },

  isConfigured(): boolean {
    return this.getProvider() !== "none";
  },

  getStatus(): { configured: boolean; provider: WhatsAppProvider } {
    const provider = this.getProvider();
    return {
      configured: provider !== "none",
      provider,
    };
  },

  async sendOtp(phone: string, otp: string): Promise<WhatsAppSendResult> {
    const provider = this.getProvider();

    if (provider === "none") {
      logger.warn(
        `[WhatsAppService] Attempted to send OTP to ${phone.slice(0, 4)}***, but no WhatsApp provider is configured.`
      );
      throw AppError.serviceUnavailable(
        "WhatsApp password recovery is currently unavailable. WhatsApp Business provider credentials are not configured."
      );
    }

    const messageBody = `Your Nirmala Water Supplier verification code is: ${otp}. This code is valid for 10 minutes. Never share this code with anyone.`;

    if (provider === "mock") {
      mockMessages.push({
        to: phone,
        body: messageBody,
        otp,
        timestamp: new Date(),
      });
      logger.info(`[WhatsAppService:Mock] Recorded OTP for ${phone.slice(0, 4)}*** in test store.`);
      return { success: true, messageId: `mock_${Date.now()}`, provider: "mock" };
    }

    if (provider === "twilio") {
      return this.sendViaTwilio(phone, messageBody);
    }

    if (provider === "meta") {
      return this.sendViaMeta(phone, otp, messageBody);
    }

    throw AppError.serviceUnavailable("No approved WhatsApp provider configured.");
  },

  async sendViaTwilio(phone: string, body: string): Promise<WhatsAppSendResult> {
    const accountSid = process.env.TWILIO_ACCOUNT_SID!;
    const authToken = process.env.TWILIO_AUTH_TOKEN!;
    const fromNumber = process.env.TWILIO_WHATSAPP_NUMBER!;

    const formattedFrom = fromNumber.startsWith("whatsapp:") ? fromNumber : `whatsapp:${fromNumber}`;
    const formattedTo = phone.startsWith("whatsapp:") ? phone : `whatsapp:${phone}`;

    const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
    const params = new URLSearchParams();
    params.append("From", formattedFrom);
    params.append("To", formattedTo);
    params.append("Body", body);

    const authHeader = `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    });

    if (!response.ok) {
      const errText = await response.text();
      logger.error(`[WhatsAppService:Twilio] API error: ${response.status} - ${errText}`);
      throw AppError.badGateway("Failed to deliver WhatsApp message via provider.");
    }

    const data = (await response.json()) as { sid?: string };
    logger.info(`[WhatsAppService:Twilio] Message dispatched, sid: ${data.sid}`);
    return { success: true, messageId: data.sid, provider: "twilio" };
  },

  async sendViaMeta(phone: string, otp: string, fallbackBody: string): Promise<WhatsAppSendResult> {
    const apiToken = process.env.WHATSAPP_API_TOKEN!;
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID!;
    const templateName = process.env.WHATSAPP_TEMPLATE_NAME;

    // Clean recipient phone (+919876543210 -> 919876543210)
    const recipient = phone.replace(/^\+/, "").replace(/\D/g, "");

    const url = `https://graph.facebook.com/v19.0/${phoneId}/messages`;

    const payload = templateName
      ? {
          messaging_product: "whatsapp",
          to: recipient,
          type: "template",
          template: {
            name: templateName,
            language: { code: "en" },
            components: [
              {
                type: "body",
                parameters: [{ type: "text", text: otp }],
              },
              {
                type: "button",
                sub_type: "url",
                index: 0,
                parameters: [{ type: "text", text: otp }],
              },
            ],
          },
        }
      : {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: recipient,
          type: "text",
          text: { preview_url: false, body: fallbackBody },
        };

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errText = await response.text();
      logger.error(`[WhatsAppService:Meta] API error: ${response.status} - ${errText}`);
      throw AppError.badGateway("Failed to deliver WhatsApp message via provider.");
    }

    const data = (await response.json()) as { messages?: [{ id: string }] };
    const messageId = data.messages?.[0]?.id;
    logger.info(`[WhatsAppService:Meta] Message dispatched, id: ${messageId}`);
    return { success: true, messageId, provider: "meta" };
  },

  // Test inspection utilities
  getMockHistory(): MockWhatsAppMessage[] {
    return [...mockMessages];
  },

  getLastMockOtp(phone?: string): string | null {
    const list = phone ? mockMessages.filter((m) => m.to === phone) : mockMessages;
    if (list.length === 0) return null;
    return list[list.length - 1].otp;
  },

  clearMockHistory(): void {
    mockMessages.length = 0;
  },
};
