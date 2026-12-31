export type ApiErrorCode =
  | "INVALID_API_KEY"
  | "API_KEY_DISABLED"
  | "API_KEY_REVOKED"
  | "RATE_LIMITED"
  | "NO_INVENTORY"
  | "REQUEST_NOT_FOUND"
  | "INVALID_OTP_FORMAT"
  | "API_ERROR"
  | "NETWORK_ERROR";

export class CxOtpApiError extends Error {
  public readonly code: ApiErrorCode | string;
  public readonly httpStatus?: number;

  constructor(code: ApiErrorCode | string, httpStatus?: number, message?: string) {
    super(message ?? code);
    this.name = "CxOtpApiError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface Country {
  country_code: string;
  name: string;
  [key: string]: unknown;
}

export interface InventoryNumber {
  phone_number: string;
  country_code?: string;
  [key: string]: unknown;
}

export interface TestRequest {
  request_id: string;
  phone_number?: string;
  poll_after_seconds?: number;
  status?: string;
  [key: string]: unknown;
}

export interface TestRequestStatus {
  request_id?: string;
  status: string;
  otp?: string;
  [key: string]: unknown;
}

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: string;
}

const API_KEY = process.env.CX_OTP_API_KEY;
const API_URL = process.env.CX_OTP_API_URL?.replace(/\/+$/, "");

if (!API_KEY) throw new Error("Missing CX_OTP_API_KEY environment variable.");
if (!API_URL) throw new Error("Missing CX_OTP_API_URL environment variable.");

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class CxOtpClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(baseUrl = API_URL!, apiKey = API_KEY!) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.apiKey = apiKey;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const maxRetries = 4;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      let response: Response;

      try {
        response = await fetch(`${this.baseUrl}${path}`, {
          ...init,
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.apiKey}`,
            ...init.headers
          }
        });
      } catch {
        throw new CxOtpApiError("NETWORK_ERROR", undefined, "Could not reach CX OTP HUB.");
      }

      let envelope: ApiEnvelope<T>;
      try {
        envelope = (await response.json()) as ApiEnvelope<T>;
      } catch {
        throw new CxOtpApiError("API_ERROR", response.status, "API returned invalid JSON.");
      }

      const errorCode = envelope?.error;
      if (response.status === 429 || errorCode === "RATE_LIMITED") {
        if (attempt === maxRetries) {
          throw new CxOtpApiError("RATE_LIMITED", 429, "Rate limit reached; retry later.");
        }
        // Always wait at least one second, plus jitter.
        await sleep(1000 + Math.floor(Math.random() * 800));
        continue;
      }

      if (!response.ok || envelope?.success !== true) {
        throw new CxOtpApiError(
          errorCode || "API_ERROR",
          response.status,
          `CX OTP HUB request failed: ${errorCode || response.status}`
        );
      }

      return envelope.data as T;
    }

    throw new CxOtpApiError("API_ERROR", undefined, "Request retry loop ended unexpectedly.");
  }

  listCountries(): Promise<Country[]> {
    return this.request<Country[]>("/countries");
  }

  listInventory(countryCode: string): Promise<unknown> {
    const code = encodeURIComponent(countryCode);
    return this.request<unknown>(`/inventory?country_code=${code}&page=1&limit=50`);
  }

  createTestRequest(countryCode: string, phoneNumber?: string): Promise<TestRequest> {
    return this.request<TestRequest>("/test-requests", {
      method: "POST",
      body: JSON.stringify({
        country_code: countryCode,
        ...(phoneNumber ? { phone_number: phoneNumber } : {})
      })
    });
  }

  getTestRequest(requestId: string): Promise<TestRequestStatus> {
    return this.request<TestRequestStatus>(`/test-requests/${encodeURIComponent(requestId)}`);
  }

  getAccount(): Promise<unknown> {
    return this.request<unknown>("/account");
  }

  getUsage(): Promise<unknown> {
    return this.request<unknown>("/usage");
  }

  getTransactions(): Promise<unknown> {
    return this.request<unknown>("/transactions");
  }
}

export const cxOtpClient = new CxOtpClient();
