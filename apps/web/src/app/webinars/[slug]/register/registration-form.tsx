"use client";

import { Check, LockKeyhole, Mail, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import {
  normalizeRegistrationPhone,
  registrationEmailConsent,
  registrationRoles,
  validateOnlineRegistration,
  type RegistrationFieldErrors,
} from "@pmaa/core/online-registration";

import { CountryPicker, type CountryOption } from "./country-picker";

type Props = {
  endpoint: string;
  sessions: { id: string; label: string }[];
  countries: CountryOption[];
  selectedSession?: string;
};

const controlClass =
  "min-h-11 w-full min-w-0 border-b border-input bg-transparent px-2 text-base outline-none focus:border-brand focus-visible:ring-2 focus-visible:ring-brand/35 aria-invalid:border-destructive sm:text-sm lg:mt-1 lg:min-h-12 lg:text-base";

export function RegistrationForm({
  endpoint,
  sessions,
  countries,
  selectedSession,
}: Props) {
  const [errors, setErrors] = useState<RegistrationFieldErrors>({});
  const [message, setMessage] = useState("");
  const [complete, setComplete] = useState(false);
  const [pending, setPending] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(true);
  const [country, setCountry] = useState<CountryOption | null>(null);
  const [phoneCountry, setPhoneCountry] = useState<CountryOption | null>(null);
  const callingCountries = countries.filter(({ callingCode }) => callingCode);
  const callingCountry = phoneCountry ?? (country?.callingCode ? country : null);
  const sending = useRef(false);

  function showErrors(
    form: HTMLFormElement,
    fieldErrors: RegistrationFieldErrors,
  ) {
    setErrors(fieldErrors);
    const firstInvalid = Array.from(form.elements).find(
      (element) =>
        "name" in element && Object.hasOwn(fieldErrors, String(element.name)),
    );
    if (firstInvalid instanceof HTMLInputElement && firstInvalid.type === "hidden") {
      form.querySelector<HTMLElement>("#country")?.focus();
    } else if (firstInvalid instanceof HTMLElement) {
      firstInvalid.focus();
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;

    const form = event.currentTarget;
    const formData = new FormData(form);
    const phone = normalizeRegistrationPhone(
      String(formData.get("phone") ?? ""),
      callingCountry?.code,
      callingCountry?.callingCode,
    );
    const result = validateOnlineRegistration({
      ...Object.fromEntries(formData),
      phone: phone ?? String(formData.get("phone") ?? ""),
      emailConsent: formData.has("emailConsent"),
      consentVersion: registrationEmailConsent.version,
    });
    setMessage("");
    if (!result.success || phone === null) {
      const fieldErrors = result.success ? {} : result.fieldErrors;
      showErrors(form, phone === null ? { ...fieldErrors, phone: "Choose a calling code and enter a valid phone number." } : fieldErrors);
      return;
    }

    setErrors({});
    sending.current = true;
    setPending(true);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(result.data),
      });
      if (response.ok) {
        setComplete(true);
        return;
      }
      const body: { fieldErrors?: RegistrationFieldErrors } =
        await response.json();
      if (body.fieldErrors && Object.keys(body.fieldErrors).length) {
        showErrors(form, body.fieldErrors);
      } else {
        setMessage("Registration could not be submitted. Please try again.");
      }
    } catch {
      setMessage("Registration could not be submitted. Please try again.");
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  function fieldProps(name: keyof RegistrationFieldErrors) {
    return {
      id: name,
      name,
      "aria-invalid": Boolean(errors[name]),
      "aria-describedby": errors[name] ? name + "-error" : undefined,
    };
  }

  function fieldError(name: keyof RegistrationFieldErrors) {
    return (
      errors[name] && (
        <p
          id={name + "-error"}
          className="mt-1 text-xs text-destructive"
          role="alert"
        >
          {errors[name]}
        </p>
      )
    );
  }

  if (complete) {
    return (
      <div
        role="status"
        className="mx-5 rounded-lg border border-border p-5 sm:mx-0"
      >
        <p className="font-semibold">Registration preview submitted</p>
        <p className="mt-2 text-sm text-muted-foreground">
          This was a test submission. No place was reserved and no email will be
          sent.
        </p>
      </div>
    );
  }

  return (
    <form action={endpoint} method="post" onSubmit={submit} noValidate>
      <div className="mb-6 px-5 text-center sm:px-0 sm:text-left lg:rounded-xl lg:border lg:border-border lg:bg-lavender lg:px-6 lg:py-4">
        <label className="inline-flex min-h-8 items-center gap-2 text-sm">
          <input
            {...fieldProps("emailConsent")}
            aria-describedby={
              errors.emailConsent
                ? "email-consent-text emailConsent-error"
                : "email-consent-text"
            }
            type="checkbox"
            required
            className="size-4 accent-brand focus-visible:ring-2 focus-visible:ring-brand"
          />
          I agree to the email terms of use
        </label>
        <p id="email-consent-text" className="text-xs text-muted-foreground">
          {registrationEmailConsent.text}
        </p>
        {fieldError("emailConsent")}
        {fieldError("consentVersion")}
      </div>

      <div className="space-y-6 border-t border-border px-5 py-7 sm:rounded-lg sm:border sm:p-7 lg:space-y-8 lg:rounded-2xl lg:p-8">
        <section
          aria-labelledby="personal-info"
          className="space-y-4 lg:grid lg:grid-cols-2 lg:gap-x-8 lg:gap-y-5 lg:space-y-0"
        >
          <div className="lg:col-span-2">
            <h2 id="personal-info" className="font-bold lg:text-lg">
              Personal info
            </h2>
            <p className="text-xs text-muted-foreground">
              Enter your name as you would like it to appear on your
              certificate.
            </p>
          </div>
          <div>
            <label htmlFor="firstName" className="block text-xs">
              First name
            </label>
            <input
              {...fieldProps("firstName")}
              required
              autoComplete="given-name"
              className={controlClass}
            />
            {fieldError("firstName")}
          </div>
          <div>
            <label htmlFor="lastName" className="block text-xs">
              Last name
            </label>
            <input
              {...fieldProps("lastName")}
              required
              autoComplete="family-name"
              className={controlClass}
            />
            {fieldError("lastName")}
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="role" className="block text-xs">
              Role
            </label>
            <select
              {...fieldProps("role")}
              required
              defaultValue=""
              className={controlClass}
            >
              <option value="">Choose a role</option>
              {registrationRoles.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
            {fieldError("role")}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-2 lg:gap-x-8">
            <div className="min-w-0">
              <label htmlFor="sessionId" className="block text-xs">
                Preferred webinar session
              </label>
              <select
                {...fieldProps("sessionId")}
                required
                defaultValue={selectedSession ?? ""}
                className={controlClass}
              >
                <option value="">Choose a session</option>
                {sessions.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
              {fieldError("sessionId")}
            </div>
            <div className="min-w-0">
              <input type="hidden" name="country" value={country?.code ?? ""} />
              <CountryPicker
                id="country"
                label="Country"
                options={countries}
                value={country}
                onChange={setCountry}
                invalid={Boolean(errors.country)}
                describedBy={errors.country ? "country-error" : undefined}
                className={controlClass}
              />
              {fieldError("country")}
            </div>
          </div>
        </section>

        <section
          aria-labelledby="contacts"
          className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-x-8 lg:gap-y-4 lg:space-y-0 lg:border-t lg:pt-6"
        >
          <div className="lg:col-span-2">
            <h2 id="contacts" className="font-bold lg:text-lg">
              Contacts
            </h2>
            <p className="text-xs text-muted-foreground">
              We use these details to contact you about this webinar.
            </p>
          </div>
          <div>
            <label htmlFor="email" className="block text-xs">
              Email address
            </label>
            <div className="relative">
              <Mail
                size={15}
                aria-hidden="true"
                className="pointer-events-none absolute left-2 top-3.5 text-muted-foreground lg:top-5"
              />
              <input
                {...fieldProps("email")}
                type="email"
                autoComplete="email"
                required
                className={controlClass + " pl-8"}
              />
            </div>
            {fieldError("email")}
          </div>
          <div>
            <label htmlFor="phone" className="block text-xs">
              Phone (optional)
            </label>
            <div className="flex items-start gap-2">
              <CountryPicker
                id="phone-code"
                label="Calling code"
                options={callingCountries}
                value={callingCountry}
                onChange={setPhoneCountry}
                callingCode
                className={controlClass + " basis-28 shrink-0"}
              />
              <input
                {...fieldProps("phone")}
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                onBlur={(event) => {
                  const code = callingCountry?.callingCode;
                  const phone = normalizeRegistrationPhone(event.currentTarget.value, callingCountry?.code, code);
                  if (phone && code) event.currentTarget.value = phone.slice(code.length);
                }}
                className={controlClass + " flex-1"}
              />
            </div>
            {fieldError("phone")}
          </div>
        </section>

        <div className="lg:border-t lg:pt-6">
          <label htmlFor="school" className="block font-bold lg:text-lg">
            School/Institution
          </label>
          <p className="text-xs text-muted-foreground">
            Enter your school or institution name.
          </p>
          <input
            {...fieldProps("school")}
            required
            autoComplete="organization"
            className={controlClass}
          />
          {fieldError("school")}
        </div>

        {showPrivacy && (
          <div className="flex items-start gap-2 rounded-lg bg-[#eff0f2] p-3 text-xs">
            <LockKeyhole
              size={15}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-muted-foreground"
            />
            <p>
              We take privacy issues seriously. You can be sure that your
              personal data is securely protected.
            </p>
            <button
              type="button"
              aria-label="Dismiss privacy notice"
              onClick={() => setShowPrivacy(false)}
              className="ml-auto grid size-7 shrink-0 place-items-center rounded hover:bg-white focus-visible:ring-2 focus-visible:ring-brand"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 px-5 sm:mt-5 sm:px-0 lg:mt-6">
        {message && (
          <p role="alert" className="text-sm text-destructive">
            {message}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 items-center gap-2 rounded bg-brand px-6 text-sm font-medium text-white hover:bg-brand-2 focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:opacity-60 lg:min-w-36 lg:justify-center"
        >
          <Check size={16} aria-hidden="true" />
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
