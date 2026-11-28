# WhatsApp Business Provider Configuration & OTP Delivery Prerequisite

This document outlines the configuration requirements for the customer password recovery flow via WhatsApp OTP in Nirmala Water Supplier (NWS).

## Overview

Self-service password recovery delivers a one-time 6-digit password reset code to a customer's registered phone number via WhatsApp.

To maintain production integrity and prevent silent delivery failures:
- **No Mock OTPs in Production:** If WhatsApp Business provider credentials are not configured, the system truthfulness policy prevents claiming an OTP was dispatched. The frontend and backend return a clear, truthful service unavailable response explaining the prerequisite.
- **Enumeration Resistant:** When configured, whether a phone number exists or not returns identical timing-equalized messages.
- **Session Invalidation:** Successful password reset increments `tokenVersion`, invalidating all active refresh tokens and active user sessions.

---

## Supported Production Providers

The backend supports two standard enterprise WhatsApp Business providers:

### Option A: Meta WhatsApp Cloud API (Recommended)

To configure Meta WhatsApp Cloud API via Meta for Developers:

| Environment Variable | Description | Example / Format |
|---|---|---|
| `WHATSAPP_API_TOKEN` | Meta System User permanent Access Token with `whatsapp_business_messaging` permission | `EAAx...` |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta WhatsApp Business Phone Number ID | `105928372615281` |
| `WHATSAPP_TEMPLATE_NAME` | (Optional) Approved template name for OTP authentication messages | `nws_otp_verification` |

#### Template Requirements (Meta)
- **Category:** Authentication
- **Variables:** Single 1-minute to 10-minute code parameter `{{1}}` with an optional Copy Code button.
- If `WHATSAPP_TEMPLATE_NAME` is omitted, the provider falls back to direct conversational message payload where permitted by the 24-hour service window.

---

### Option B: Twilio Programmable Messaging (WhatsApp)

To configure Twilio WhatsApp Business:

| Environment Variable | Description | Example / Format |
|---|---|---|
| `TWILIO_ACCOUNT_SID` | Twilio Account SID | `ACXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX` |
| `TWILIO_AUTH_TOKEN` | Twilio Auth Token | Secret value configured in server env |
| `TWILIO_WHATSAPP_NUMBER` | Twilio WhatsApp sender number or alphanumeric sender | `whatsapp:+14155238886` or `+919876543210` |

---

## Local Development & Automated Testing

In local development or test runners:
- When `NODE_ENV === "test"` or `ENABLE_MOCK_WHATSAPP === "true"`, the system activates an isolated in-memory test store (`whatsappService.getMockHistory()`).
- No external HTTP calls are dispatched in automated testing.
- Test OTPs are retained in test memory only and never written to disk or logs.
