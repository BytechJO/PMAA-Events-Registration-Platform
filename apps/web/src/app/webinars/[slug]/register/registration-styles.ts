/** Visual styles shared by the online and in-person registration forms. */
export const registrationStyles = {
  control:
    "min-h-11 w-full min-w-0 border-b border-input bg-transparent px-2 text-base outline-none focus:border-brand focus-visible:ring-2 focus-visible:ring-brand/35 aria-invalid:border-destructive sm:text-sm lg:mt-1 lg:min-h-12 lg:text-base",
  consent:
    "mb-6 px-5 text-center sm:px-0 sm:text-left lg:rounded-xl lg:border lg:border-border lg:bg-lavender lg:px-6 lg:py-4",
  card:
    "space-y-6 border-t border-border px-5 py-7 sm:rounded-lg sm:border sm:p-7 lg:space-y-8 lg:rounded-2xl lg:p-8",
  info:
    "space-y-4 lg:grid lg:grid-cols-2 lg:gap-x-8 lg:gap-y-5 lg:space-y-0",
  contacts:
    "space-y-3 lg:grid lg:grid-cols-2 lg:gap-x-8 lg:gap-y-4 lg:space-y-0 lg:border-t lg:pt-6",
  actions:
    "flex flex-wrap items-center justify-end gap-3 px-5 sm:mt-5 sm:px-0 lg:mt-6",
  submit:
    "inline-flex min-h-11 items-center gap-2 rounded bg-brand px-6 text-sm font-medium text-white hover:bg-brand-2 focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:opacity-60 lg:min-w-36 lg:justify-center",
  status:
    "mx-5 rounded-lg border border-border p-5 sm:mx-0",
} as const;
