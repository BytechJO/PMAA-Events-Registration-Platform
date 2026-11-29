"use client";

import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown } from "lucide-react";

export type CountryOption = { code: string; label: string; callingCode?: string };

type Props = {
  id: string;
  label: string;
  options: CountryOption[];
  value: CountryOption | null;
  onChange: (option: CountryOption | null) => void;
  callingCode?: boolean;
  invalid?: boolean;
  describedBy?: string;
  className: string;
};

function Flag({ code }: { code: string }) {
  return <span aria-hidden="true" className={"fi shrink-0 fi-" + code.toLowerCase()} />;
}

export function CountryPicker({
  id, label, options, value, onChange, callingCode, invalid, describedBy, className,
}: Props) {
  const labelId = id + "-label";
  const valueId = id + "-value";

  return (
    <Combobox.Root
      items={options}
      value={value}
      onValueChange={onChange}
      itemToStringLabel={(option) => callingCode ? option.label + " " + option.callingCode : option.label}
      isItemEqualToValue={(item, selected) => item.code === selected.code}
    >
      <span id={labelId} className={callingCode ? "sr-only" : "block text-xs"}>
        {label}
      </span>
      <Combobox.Trigger
        id={id}
        type="button"
        aria-labelledby={labelId + " " + valueId}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        className={className + " flex items-center gap-2 text-left"}
      >
        {value && <Flag code={value.code} />}
        <span id={valueId} className="min-w-0 flex-1 truncate">
          {value ? (callingCode ? value.callingCode : value.label) : (callingCode ? "Code" : "Choose a country")}
        </span>
        <ChevronDown size={14} aria-hidden="true" className="shrink-0 text-muted-foreground" />
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner align="start" sideOffset={4} className="z-50">
          <Combobox.Popup aria-label={label} className="w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-white p-2 shadow-lg">
            <Combobox.Input
              aria-label={callingCode ? "Search country or calling code" : "Search countries"}
              placeholder={callingCode ? "Search country or code" : "Search countries"}
              className="mb-1 w-full rounded-md border px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
            />
            <Combobox.Empty className="px-3 py-2 text-sm text-muted-foreground">No matching countries.</Combobox.Empty>
            <Combobox.List className="max-h-[min(16rem,45dvh)] overflow-y-auto text-sm">
              {(option: CountryOption) => (
                <Combobox.Item
                  key={option.code}
                  value={option}
                  className="flex min-h-10 cursor-pointer items-center gap-2 rounded px-3 data-highlighted:bg-lavender"
                >
                  <Flag code={option.code} />
                  <span className="flex-1">{option.label}</span>
                  {callingCode && <span className="shrink-0 text-muted-foreground">{option.callingCode}</span>}
                  <Combobox.ItemIndicator><Check size={14} aria-hidden="true" /></Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}