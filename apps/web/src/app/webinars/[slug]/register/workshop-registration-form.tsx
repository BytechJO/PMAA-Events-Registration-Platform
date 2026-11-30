"use client";

import Link from "next/link";
import { Check, Clock3, Mail, MapPin } from "lucide-react";
import { useState, type FormEvent } from "react";
import { normalizeRegistrationPhone } from "@pmaa/core/online-registration";
import { workshopConsent, workshopRegistrationSchema } from "@pmaa/core/workshop-registration";
import { CountryPicker, type CountryOption } from "./country-picker";
import { registrationStyles } from "./registration-styles";

type Props = {
  eventTitle: string;
  sessionsHref: string;
  when: string;
  venueName: string;
  venueAddress: string;
  program: string;
  countries: CountryOption[];
};

const fields = ["name", "email", "phone", "program", "comments", "emailConsent", "whatsappConsent"] as const;
type Field = (typeof fields)[number];
type Errors = Partial<Record<Field, string>>;
const controlClass = registrationStyles.control;
const checkboxClass = "size-4 shrink-0 accent-brand focus-visible:ring-2 focus-visible:ring-brand";

export function WorkshopRegistrationForm({ eventTitle, sessionsHref, when, venueName, venueAddress, program, countries }: Props) {
  const [phoneCountry, setPhoneCountry] = useState<CountryOption | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [received, setReceived] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    // Preview controls have IDs but no names, so native submits never send preview data.
    const field = (key: Field) => form.querySelector<HTMLInputElement | HTMLTextAreaElement>("#workshop-" + key);
    const checked = (key: Field) => {
      const control = field(key);
      return control instanceof HTMLInputElement && control.checked;
    };
    const phone = normalizeRegistrationPhone(field("phone")?.value ?? "", phoneCountry?.code, phoneCountry?.callingCode);
    const result = workshopRegistrationSchema.safeParse({
      name: field("name")?.value,
      email: field("email")?.value,
      phone: phone ?? "",
      program,
      comments: field("comments")?.value,
      emailConsent: checked("emailConsent"),
      whatsappConsent: checked("whatsappConsent"),
      consentVersion: workshopConsent.version,
    });

    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      const nextErrors: Errors = {};
      for (const key of fields) nextErrors[key] = fieldErrors[key]?.[0];
      setErrors(nextErrors);
      const firstInvalid = fields.find((key) => nextErrors[key]);
      if (firstInvalid) field(firstInvalid)?.focus();
      return;
    }

    setReceived(true);
  }

  function fieldProps(field: Field) {
    return {
      id: "workshop-" + field,
      "aria-invalid": Boolean(errors[field]),
      "aria-describedby": errors[field] ? "workshop-" + field + "-error" : undefined,
    };
  }

  function fieldError(field: Field) {
    return errors[field] && (
      <p id={"workshop-" + field + "-error"} role="alert" className="mt-1 text-xs text-destructive">{errors[field]}</p>
    );
  }

  const back = <Link href={sessionsHref} className="text-sm font-semibold text-brand underline">Back to sessions</Link>;

  if (received) {
    return (
      <section role="status" className={registrationStyles.status}>
        <Clock3 aria-hidden="true" className="mb-4 size-8 text-warn" />
        <h2 className="text-2xl font-bold text-brand">Request received</h2>
        <p className="mt-3 font-semibold">{eventTitle}</p>
        <p className="mt-1 text-sm text-muted-foreground">{when}</p>
        <div className="my-5 rounded-lg bg-warn-soft p-4 text-sm">
          <p className="font-semibold">Pending review</p>
          <p className="mt-1">This was a preview. No request was saved or sent, and no place was reserved.</p>
        </div>
        {back}
      </section>
    );
  }

  return (
    <form method="post" onSubmit={submit} noValidate aria-label="Request a place">
      <div className={registrationStyles.consent}>
        <label className="inline-flex min-h-8 items-center gap-2 text-sm">
          <input {...fieldProps("emailConsent")} type="checkbox" required className={checkboxClass} />
          {workshopConsent.email}
        </label>
        {fieldError("emailConsent")}
        <div>
          <label className="inline-flex min-h-8 items-center gap-2 text-sm">
            <input {...fieldProps("whatsappConsent")} type="checkbox" className={checkboxClass} />
            <span>{workshopConsent.whatsapp} <span className="text-muted-foreground">(optional)</span></span>
          </label>
        </div>
      </div>

      <div className={registrationStyles.card}>
        <section aria-labelledby="workshop-personal-info" className={registrationStyles.info}>
          <div className="lg:col-span-2">
            <h2 id="workshop-personal-info" className="font-bold lg:text-lg">Personal info</h2>
            <p className="text-xs text-muted-foreground">Enter your name as you would like it to appear on your certificate.</p>
          </div>
          <div>
            <label htmlFor="workshop-name" className="block text-xs">Attendee name</label>
            <input {...fieldProps("name")} autoComplete="name" required maxLength={150} className={controlClass} />
            {fieldError("name")}
          </div>
          <div>
            <label htmlFor="workshop-program" className="block text-xs">Interested program</label>
            <input {...fieldProps("program")} value={program} readOnly className={controlClass} />
            {fieldError("program")}
          </div>
          <div className="lg:col-span-2">
            <h3 className="text-sm font-semibold">Selected workshop session</h3>
            <p className="mt-1 flex items-start gap-2 text-sm">
              <Clock3 aria-hidden="true" className="size-4 shrink-0 text-brand" />
              {when}
            </p>
            <p className="mt-1 flex items-start gap-2 text-sm">
              <MapPin aria-hidden="true" className="size-4 shrink-0 text-brand" />
              <span>{venueName}, {venueAddress}</span>
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="text-xs font-semibold text-ok">Places available</span>
              {back}
            </div>
          </div>
        </section>

        <section aria-labelledby="workshop-contacts" className={registrationStyles.contacts}>
          <div className="lg:col-span-2">
            <h2 id="workshop-contacts" className="font-bold lg:text-lg">Contacts</h2>
            <p className="text-xs text-muted-foreground">We use these details to contact you about this workshop.</p>
          </div>
          <div>
            <label htmlFor="workshop-email" className="block text-xs">Email</label>
            <div className="relative">
              <Mail size={15} aria-hidden="true" className="pointer-events-none absolute left-2 top-3.5 text-muted-foreground lg:top-5" />
              <input {...fieldProps("email")} type="email" autoComplete="email" required className={controlClass + " pl-8"} />
            </div>
            {fieldError("email")}
          </div>
          <div>
            <label htmlFor="workshop-phone" className="block text-xs">Phone (WhatsApp)</label>
            <div className="flex items-start gap-2">
              <CountryPicker
                id="workshop-calling-code"
                label="Calling code"
                options={countries}
                value={phoneCountry}
                onChange={setPhoneCountry}
                callingCode
                className={controlClass + " basis-28 shrink-0"}
              />
              <input {...fieldProps("phone")} type="tel" inputMode="tel" autoComplete="tel-national" required className={controlClass + " flex-1"} />
            </div>
            {fieldError("phone")}
          </div>
        </section>

        <div className="lg:border-t lg:pt-6">
          <label htmlFor="workshop-comments" className="block font-bold lg:text-lg">Comments (optional)</label>
          <textarea {...fieldProps("comments")} rows={3} maxLength={1000} className={controlClass} />
          {fieldError("comments")}
        </div>

        <div className="rounded-lg bg-[#eff0f2] p-3 text-xs">
          <p>Registration preview. Use sample details. PMAA reviews requests before confirming a place.</p>
        </div>
      </div>

      <div className={registrationStyles.actions}>
        <button type="submit" className={registrationStyles.submit}>
          <Check size={16} aria-hidden="true" />
          Send my request
        </button>
      </div>
    </form>
  );
}
