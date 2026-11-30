// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RegistrationForm } from "./registration-form";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const endpoint = "/api/public/events/demo/register";
let root: Root;
let host: HTMLDivElement;
let form: HTMLFormElement;

function field<T extends HTMLInputElement | HTMLSelectElement>(name: string) {
  return form.elements.namedItem(name) as T;
}

function submit() {
  act(() => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

beforeEach(() => {
  push.mockClear();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root.render(<RegistrationForm
      endpoint={endpoint}
      confirmationPath="/webinars/demo/registered"
      countries={[{ code: "JO", label: "Jordan" }]}
      sessions={[{ id: "demo-open", label: "Demo webinar" }]}
      selectedSession="demo-open"
    />);
  });
  form = host.querySelector("form")!;
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("FR-003 registration form component", () => {
  it("shows inline errors, requires consent, and focuses the first invalid control", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(field<HTMLInputElement>("emailConsent").checked).toBe(false);

    submit();

    expect(host.querySelector("#firstName-error")?.textContent).toBe("Enter your first name.");
    expect(field("firstName").getAttribute("aria-invalid")).toBe("true");
    expect(host.querySelector("#role-error")?.textContent).toBe("Choose a valid role.");
    expect(host.querySelector("#emailConsent-error")?.textContent).toBe("Agree to receive emails about this webinar.");
    expect(document.activeElement).toBe(field("emailConsent"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([true, false])("disables Save until the request completes (accepted: %s)", async (accepted) => {
    let respond!: (response: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => { respond = resolve; }));
    vi.stubGlobal("fetch", fetchMock);

    field("firstName").value = "Samer";
    field("lastName").value = "Teacher";
    field("school").value = "Example School";
    field("email").value = "teacher@example.org";
    form.querySelector<HTMLInputElement>('input[name="country"]')!.value = "JO";
    field("role").value = "Teacher";
    field<HTMLInputElement>("emailConsent").checked = true;

    const save = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    submit();
    expect(save.disabled).toBe(true);
    expect(save.textContent).toContain("Saving");
    submit();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(endpoint, expect.objectContaining({
      method: "POST",
      body: expect.stringContaining('"emailConsent":true'),
    }));

    await act(async () => {
      respond(Response.json(accepted ? { previewToken: "preview-abcdefgh" } : { fieldErrors: { sessionId: "Session closed." } }, {
        status: accepted ? 200 : 409,
      }));
    });

    if (accepted) {
      expect(push).toHaveBeenCalledWith("/webinars/demo/registered?token=preview-abcdefgh");
    } else {
      expect(save.disabled).toBe(false);
      expect(host.querySelector("#sessionId-error")?.textContent).toBe("Session closed.");
      expect(document.activeElement).toBe(field("sessionId"));
    }
  });
});
