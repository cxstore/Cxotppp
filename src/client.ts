
import "dotenv/config";

const API_URL = (
  process.env.CX_OTP_API_URL ??
  "https://cxotp-hub.base44.app/api/public-routes/v1"
).replace(/\/+$/, "");

export class CxOtpApiError extends Error {
  constructor(
    public readonly code: string,
    public readonly status?: number,
    message?: string
  ) {
    super(message ?? code);
    this.name = "CxOtpApiError";
  }
}

export interface Country {
  name: string;
  country_code: string;
  iso_code: string;
  dial_code: string;
  inventory_count: number;
}

export interface InventoryNumber {
  phone_number: string;
  [key: string]: unknown;
}

export interface CreateTestRequestResponse {
  request_id: string;
  phone_number?: string;
  poll_after_seconds?: number;
  [key: string]: unknown;
}

export interface TestRequestStatus {
  status: "pending" | "processing" | "completed" | "failed" | "cancelled" | "expired" | string;
  otp?: string;
  phone_number?: string;
  [key: string]: unknown;
}

type ApiEnvelope<T> = {
  success: boolean;
  data?: T;
  error?: string;
};

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retries = 2
): Promise<T> {
  const apiKey = process.env.CX_OTP_API_KEY;

  if (!apiKey) {
    throw new CxOtpApiError("MISSING_API_KEY", undefined, "CX_OTP_API_KEY is missing.");
  }

  for (let attempt = 0; ; attempt++) {
    let response: Response;

    try {
      response = await fetch(`${API_URL}${path}`, {
        ...options,
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${apiKey}`,
          ...(options.body ? { "Content-Type": "application/json" } : {}),
          ...options.headers
        }
      });
    } catch {
      throw new CxOtpApiError(
        "CONNECTION_ERROR",
        undefined,
        "Could not connect to CX OTP API."
      );
    }

    if (response.status === 429 && attempt < retries) {
      const delay = 1000 + Math.floor(Math.random() * 800);
      await new Promise(resolve => setTimeout(resolve, delay));
      continue;
    }

    let result: ApiEnvelope<T>;

    try {
      result = await response.json() as ApiEnvelope<T>;
    } catch {
      throw new CxOtpApiError(
        "INVALID_RESPONSE",
        response.status,
        `Invalid API response: HTTP ${response.status}`
      );
    }

    if (!response.ok || result.success !== true) {
      throw new CxOtpApiError(
        result.error ?? `HTTP_${response.status}`,
        response.status,
        result.error ?? "CX OTP API request failed."
      );
    }

    return result.data as T;
  }
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;

  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;

    for (const key of ["items", "countries", "inventory", "numbers", "results", "data"]) {
      if (Array.isArray(obj[key])) return obj[key] as unknown[];
    }
  }

  return [];
}

export const cxOtpClient = {
  async listCountries(): Promise<Country[]> {
    const data = await apiRequest<unknown>("/countries");

    return asArray(data)
      .filter((item): item is Record<string, unknown> =>
        !!item && typeof item === "object"
      )
      .map(item => {
        const dialCode = String(item.dial_code ?? item.country_code ?? "");

        return {
          name: String(item.name ?? "Unknown"),
          country_code: dialCode,
          dial_code: dialCode,
          iso_code: String(item.iso_code ?? ""),
          inventory_count: Number(item.inventory_count ?? 0)
        };
      })
      .filter(country =>
        country.country_code.length > 0 &&
        country.inventory_count > 0
      );
  },

  async getCountry(countryCode: string): Promise<unknown> {
    return apiRequest(`/countries/${encodeURIComponent(countryCode)}`);
  },

  async listInventory(countryCode: string): Promise<InventoryNumber[]> {
    const params = new URLSearchParams({
      country_code: countryCode,
      page: "1",
      limit: "20"
    });

    const data = await apiRequest<unknown>(`/inventory?${params}`);

    return asArray(data).filter(
      (item): item is InventoryNumber =>
        !!item &&
        typeof item === "object" &&
        typeof (item as Record<string, unknown>).phone_number === "string"
    );
  },

  async createTestRequest(
    countryCode: string,
    phoneNumber?: string
  ): Promise<CreateTestRequestResponse> {
    const body: Record<string, string> = {
      country_code: countryCode
    };

    if (phoneNumber) body.phone_number = phoneNumber;

    return apiRequest<CreateTestRequestResponse>("/test-requests", {
      method: "POST",
      body: JSON.stringify(body)
    });
  },

  async getTestRequest(requestId: string): Promise<TestRequestStatus> {
    return apiRequest<TestRequestStatus>(
      `/test-requests/${encodeURIComponent(requestId)}`
    );
  },

  async getAccount(): Promise<unknown> {
    return apiRequest("/account");
  },

  async getUsage(): Promise<unknown> {
    return apiRequest("/usage");
  },

  async getTransactions(): Promise<unknown> {
    return apiRequest("/transactions");
  }
};
