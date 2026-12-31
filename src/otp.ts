
import {
  CxOtpApiError,
  cxOtpClient,
  type TestRequestStatus
} from "./client.js";

const sleep = (ms: number) =>
  new Promise(resolve => setTimeout(resolve, ms));

export async function createRequestAndWaitForOtp(
  countryCode: string,
  phoneNumber?: string,
  timeoutMs = 120_000
): Promise<{
  requestId: string;
  phoneNumber?: string;
  otp: string;
}> {
  const created = await cxOtpClient.createTestRequest(
    countryCode,
    phoneNumber
  );

  if (!created.request_id) {
    throw new CxOtpApiError(
      "API_ERROR",
      undefined,
      "API did not return request_id."
    );
  }

  const firstDelay =
    Math.max(1, Number(created.poll_after_seconds ?? 5)) * 1000;

  await sleep(firstDelay);

  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const result: TestRequestStatus =
      await cxOtpClient.getTestRequest(created.request_id);

    if (result.status === "completed") {
      if (typeof result.otp !== "string" || result.otp.length === 0) {
        throw new CxOtpApiError(
          "INVALID_OTP_FORMAT",
          undefined,
          "Completed test request did not contain a valid OTP string."
        );
      }

      return {
        requestId: created.request_id,
        phoneNumber: result.phone_number ?? created.phone_number ?? phoneNumber,
        otp: result.otp
      };
    }

    if (
      result.status === "failed" ||
      result.status === "cancelled" ||
      result.status === "expired"
    ) {
      throw new CxOtpApiError(
        "API_ERROR",
        undefined,
        `Test request ended with status: ${result.status}`
      );
    }

    await sleep(1500);
  }

  throw new CxOtpApiError(
    "API_ERROR",
    undefined,
    "Timed out waiting for simulated OTP."
  );
}
