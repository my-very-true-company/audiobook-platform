/** Outbound SMS. Business code never knows which provider is used. */
export abstract class SmsSender {
  abstract sendOtp(phone: string, code: string): Promise<void>;
  abstract send(phone: string, text: string): Promise<void>;
}
