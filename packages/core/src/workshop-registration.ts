import { parsePhoneNumberFromString } from "libphonenumber-js";
import { z } from "zod";

export const workshopConsent = {
  version: "workshop-v1",
  email: "I agree that PMAA may contact me by email about this workshop.",
  whatsapp: "I agree to receive workshop details on WhatsApp at the number above.",
} as const;

const phoneMessage = "Choose a calling code and enter a valid phone number.";

export const workshopRegistrationSchema = z.strictObject({
  name: z.string().trim().min(2, "Enter the attendee name.").max(150, "Use 150 characters or fewer."),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
  phone: z.string().regex(/^\+[1-9]\d{6,14}$/, phoneMessage).refine((phone) => {
    const parsed = parsePhoneNumberFromString(phone, { extract: false });
    return parsed?.isPossible() && parsed.number === phone;
  }, phoneMessage),
  program: z.string().trim().min(1, "Choose a program."),
  comments: z.string().trim().max(1000, "Use 1,000 characters or fewer."),
  emailConsent: z.literal(true, { error: "Agree to receive workshop emails." }),
  whatsappConsent: z.boolean(),
  consentVersion: z.literal(workshopConsent.version),
});
