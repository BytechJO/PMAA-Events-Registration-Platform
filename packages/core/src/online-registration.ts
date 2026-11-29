import { z } from "zod";
import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

const countryCodes = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ " +
  "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR " +
  "GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP " +
  "KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS " +
  "MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS " +
  "RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ " +
  "UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" ");

const countrySet = new Set(countryCodes);
/** Format once on the server so both renders use the same country names and order. */
export function getRegistrationCountries() {
  const regions = new Intl.DisplayNames(["en"], { type: "region" });
  const callingCodes = new Map<string, string>(getCountries().map((code) => [code, "+" + getCountryCallingCode(code)]));
  return countryCodes
    .map((code) => ({ code, label: regions.of(code) ?? code, callingCode: callingCodes.get(code) }))
    .sort((a, b) => a.label.localeCompare(b.label, "en"));
}

/** Converts a local number according to the selected region's dialing rules. */
export function normalizeRegistrationPhone(input: string, region?: string, callingCode?: string) {
  const number = input.trim();
  if (!number) return "";
  if (!region || !callingCode) return null;
  const parsed = parsePhoneNumberFromString(number, { defaultCountry: region as CountryCode, extract: false });
  return parsed?.isPossible() && "+" + parsed.countryCallingCode === callingCode ? parsed.number : null;
}

export const registrationEmailConsent = {
  version: "email-v1",
  text: "I agree to receive emails about this webinar, including confirmation, reminders, and follow-up materials.",
} as const;

// Preview choices pending approval of the event's role settings.
export const registrationRoles = [
  "Teacher",
  "School Leader",
  "School Administrator",
  "Education Coordinator",
] as const;

export const onlineRegistrationSchema = z
  .strictObject({
    firstName: z.string().trim().min(1, "Enter your first name."),
    lastName: z.string().trim().min(1, "Enter your last name."),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(254, "Use 254 characters or fewer.")
      .pipe(z.email("Enter a valid email address.")),
    school: z
      .string()
      .trim()
      .min(1, "Enter your school or institution.")
      .max(200, "Use 200 characters or fewer.")
      .min(2, "Enter at least 2 characters for your school or institution."),
    country: z
      .string()
      .refine((code) => countrySet.has(code), "Choose a valid country."),
    role: z.enum(registrationRoles, { error: "Choose a valid role." }),
    phone: z
      .string()
      .max(40, "Enter a valid phone number.")
      .trim()
      .transform((phone) =>
        phone.startsWith("+") ? phone.replace(/[\s()-]/g, "") : phone,
      )
      .pipe(
        z.union([z.literal(""), z.string().regex(/^\+[1-9]\d{6,14}$/).refine((phone) => { const parsed = parsePhoneNumberFromString(phone, { extract: false }); return parsed?.isPossible() && parsed.number === phone; })], {
          error:
            "Choose a calling code and enter a valid phone number.",
        }),
      )
      .optional(),
    sessionId: z
      .string()
      .min(1, "Choose a webinar session.")
      .max(100, "Choose a valid webinar session."),
    emailConsent: z.literal(true, {
      error: "Agree to receive emails about this webinar.",
    }),
    consentVersion: z.literal(registrationEmailConsent.version, {
      error: "Refresh to see the current consent text.",
    }),
  })
  .refine(
    ({ firstName, lastName }) => {
      if (!firstName || !lastName) return true; // Missing parts already have their own errors.
      const length = Array.from(firstName + " " + lastName).length;
      return length >= 2 && length <= 150;
    },
    {
      path: ["lastName"],
      error: "Use 2 to 150 characters for your full name.",
    },
  );

export type OnlineRegistrationInput = z.input<typeof onlineRegistrationSchema>;
export type RegistrationFieldErrors = Partial<
  Record<keyof OnlineRegistrationInput, string>
>;

export function validateOnlineRegistration(input: unknown) {
  const result = onlineRegistrationSchema.safeParse(input);
  if (result.success) return { success: true as const, data: result.data };

  const fieldErrors: RegistrationFieldErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (
      typeof field === "string" &&
      Object.hasOwn(onlineRegistrationSchema.shape, field)
    ) {
      fieldErrors[field as keyof OnlineRegistrationInput] ??= issue.message;
    }
  }
  return { success: false as const, fieldErrors };
}
