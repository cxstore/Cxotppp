
import "dotenv/config";

const API_URL = (
  process.env.CX_OTP_API_URL ??
  "https://cxotp-hub.base44.app/api/public-routes/v1"
).replace(/\/+$/, "");

const API_KEY = process.env.CX_OTP_API_KEY;

if (!API_KEY) {
  throw new Error("Missing CX_OTP_API_KEY environment variable.");
}

export interface Country {
  name: string;
  country_code: string;
  iso_code: string;
  dial_code: string;
  inventory_count: number;
}

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: string;
};

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retries = 2
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    let response: Response;

    try {
      response = await fetch(`${API_URL}${path}`, {
        ...options,
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${API_KEY}`,
          ...(options.body
            ? { "Content-Type": "application/json" }
            : {}),
          ...options.headers
        }
      });
    } catch {
      throw new Error("Could not connect to CX OTP API.");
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
      throw new Error(
        `Invalid JSON response from API: HTTP ${response.status}`
      );
    }

    if (!response.ok || result.success !== true) {
      throw new Error(
        result.error || `API request failed: HTTP ${response.status}`
      );
    }

    return result.data;
  }
}

// Get enabled countries
export async function listCountries(): Promise<Country[]> {
  const data = await apiRequest<unknown>("/countries");

  // API may return the array directly or inside a countries property.
  let items: any[] = [];

  if (Array.isArray(data)) {
    items = data;
  } else if (
    data &&
    typeof data === "object" &&
    Array.isArray((data as any).countries)
  ) {
    items = (data as any).countries;
  }

  return items
    .map((item: any): Country => {
      const dialCode = String(
        item.dial_code ??
        item.country_code ??
        ""
      );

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
}

// Get one country
export async function getCountry(countryCode: string) {
  return apiRequest<any>(
    `/countries/${encodeURIComponent(countryCode)}`
  );
}

// Get available test-number inventory
export async function listInventory(countryCode: string) {
  const params = new URLSearchParams({
    country_code: countryCode,
    page: "1",
    limit: "20"
  });

  const data = await apiRequest<any>(
    `/inventory?${params.toString()}`
  );

  if (Array.isArray(data)) {
    return data;
  }

  return (
    data?.items ??
    data?.inventory ??
    data?.numbers ??
    data?.results ??
    []
  );
}

// Create a test request
export async function createTestRequest(
  countryCode: string,
  phoneNumber?: string
) {
  const body: Record<string, string> = {
    country_code: countryCode
  };

  if (phoneNumber) {
    body.phone_number = phoneNumber;
  }

  return apiRequest<any>("/test-requests", {
    method: "POST",
    body: JSON.stringify(body)
  });
}

// Get test request status
export async function getTestRequest(requestId: string) {
  return apiRequest<any>(
    `/test-requests/${encodeURIComponent(requestId)}`
  );
}

// Account information
export async function getAccount() {
  return apiRequest<any>("/account");
}

// API usage
export async function getUsage() {
  return apiRequest<any>("/usage");
}

// Transaction history
export async function getTransactions() {
  return apiRequest<any>("/transactions");
}
