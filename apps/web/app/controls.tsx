"use client";
import { useState, useEffect, type FormEvent } from "react";
import { Copy, Eye, EyeOff, KeyRound, Trash2, Soup } from "lucide-react";
import { city, diet, allergen } from "../../../packages/contracts";
import type { Identity } from "../../../packages/db/auth";
export async function api<T>(
  path: string,
  body?: object,
  method = body ? "POST" : "GET",
): Promise<T> {
  const r = await fetch("/api/" + path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const value = await r.json().catch(() => null);
  if (!r.ok)
    throw Error(
      value?.error?.code?.replaceAll("_", " ") ??
        (r.status === 401
          ? "Please sign in again"
          : r.status === 429
            ? "Too many requests. Try later."
            : "Could not reach Twiggy"),
    );
  return value;
}
export function Brand() {
  return (
    <div className="brand">
      <Soup size={33} strokeWidth={2.35} />
      Twiggy <em>Genie</em>
    </div>
  );
}
export function Bowl() {
  return (
    <svg viewBox="0 0 320 191" className="bowl" aria-hidden="true">
      <ellipse cx="161" cy="173" rx="109" ry="9" fill="#40271a" opacity=".13" />
      <g
        stroke="#39241d"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M150 88 Q119 23 78 36 Q77 90 150 88 M159 91 Q171 18 224 24 Q222 72 159 91"
          fill="#89a268"
        />
        <path
          d="M137 81L93 48 M169 78L208 39 M214 83L289 20 M224 88L303 41"
          fill="none"
        />
        <path
          d="M57 103 Q72 55 111 68 Q130 24 174 65 Q197 49 219 78 Q250 73 261 103"
          fill="#fff6de"
        />
        <circle cx="102" cy="85" r="18" fill="#e96735" />
        <path d="M151 101a32 32 0 0 1 64 0Z" fill="#fffaf0" />
        <circle cx="182" cy="93" r="13" fill="#ffbd3e" />
        <path
          d="M38 97H282 Q264 151 208 163L202 173H118L111 163Q57 151 38 97Z"
          fill="#ed6933"
        />
        <path
          d="M47 111H273 M136 134q24 21 48 0"
          stroke="#ffefcd"
          fill="none"
        />
        <path
          d="M49 49v20m-10-10h20M244 14v14m-7-7h14M131 9q-10 10 0 20M151 6q-10 10 0 20"
          fill="none"
        />
      </g>
    </svg>
  );
}
export function Account({
  profile,
  done,
}: {
  profile?: Identity;
  done: () => void;
}) {
  const [visible, setVisible] = useState(false);
  const [login, setLogin] = useState(true),
    [error, fail] = useState(""),
    [loading, busy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const credentials = { email: f.get("email"), password: f.get("password") };
    const data = {
      city: f.get("city"),
      diet: f.get("diet"),
      allergens: f.getAll("allergens"),
      budget: Number(f.get("budget")),
    };
    const address = f.get("address");
    busy(true);
    fail("");
    try {
      if (profile) await api("profile", { ...data, address }, "PATCH");
      else if (login) await api("auth/login", credentials);
      else {
        await api("auth/register", { ...credentials, ...data });
        await api("profile", { address }, "PATCH");
      }
      done();
    } catch (e) {
      fail(String(e));
    } finally {
      busy(false);
    }
  }
  const form = (
    <form onSubmit={submit} className="form">
      <h2>
        {profile
          ? "Your preferences"
          : login
            ? "Welcome back"
            : "Create your account"}
      </h2>
      {!profile && (
        <>
          <label>
            Email
            <input
              name="email"
              type="email"
              placeholder={login ? "example@gmail.com" : undefined}
              autoComplete="email"
              required
            />
          </label>
          <div>
            <label htmlFor="auth-password">Password</label>
            <div className="password-field">
              <input
                id="auth-password"
                name="password"
                type={visible ? "text" : "password"}
                minLength={10}
                maxLength={128}
                placeholder={login ? "your password" : "At least 10 characters"}
                autoComplete={login ? "current-password" : "new-password"}
                required
              />
              <button
                type="button"
                aria-label={visible ? "Hide password" : "Show password"}
                onClick={() => setVisible(!visible)}
              >
                {visible ? (
                  <EyeOff size={20} aria-hidden="true" />
                ) : (
                  <Eye size={20} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </>
      )}
      {(profile || !login) && (
        <>
          <div className="pair">
            <label>
              City
              <select name="city" defaultValue={profile?.city}>
                {city.options.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Diet
              <select name="diet" defaultValue={profile?.diet}>
                {diet.options.map((v, i) => (
                  <option key={v} value={v}>
                    {["Vegetarian", "Jain", "Eggetarian", "Non-vegetarian"][i]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Delivery address
            <input
              name="address"
              maxLength={200}
              required
              defaultValue={profile?.address ?? ""}
            />
          </label>
          <small>Delivery estimates use approximate city coordinates.</small>
          <label>
            Order budget (₹)
            <input
              type="number"
              min={1}
              max={2147483647}
              name="budget"
              defaultValue={profile?.default_budget ?? 500}
              required
            />
          </label>
          <fieldset>
            <legend>Exclude allergens</legend>
            <div className="flex flex-wrap gap-2">
              {allergen.options.map((v) => (
                <label className="chip" key={v}>
                  <input
                    type="checkbox"
                    name="allergens"
                    value={v}
                    defaultChecked={profile?.allergens.includes(v)}
                  />
                  {v.replace("_", " ")}
                </label>
              ))}
            </div>
          </fieldset>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button disabled={loading} className="primary">
        {profile ? "Save preferences" : login ? "Sign in" : "Create account"}
      </button>
      {!profile && (
        <button
          type="button"
          onClick={() => {
            setVisible(false);
            setLogin(!login);
            fail("");
          }}
        >
          {login ? "New here? Create account" : "Already registered? Sign in"}
        </button>
      )}
    </form>
  );
  return profile ? (
    form
  ) : (
    <div className="auth">
      <section>
        <Brand />
        <h1>
          Good food,
          <br />
          <i>just ask.</i>
        </h1>
        <Bowl />
      </section>
      {form}
    </div>
  );
}
type Key = {
  id: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
};
export function Keys({ endpoint }: { endpoint: string }) {
  const [keys, set] = useState<Key[]>([]),
    [page, go] = useState(1),
    [secret, show] = useState(""),
    [notice, tell] = useState("");
  const path = "auth/mcp-tokens";
  useEffect(() => {
    api<Key[]>(path + "?page=" + page)
      .then(set)
      .catch((e) => tell(String(e)));
  }, [page]);
  async function change(id?: string) {
    try {
      show("");
      tell("");
      if (id) await api(path + "/" + id, {}, "DELETE");
      else show((await api<{ token: string }>(path, {})).token);
      go(1);
      set(await api<Key[]>(path));
    } catch (e) {
      tell(String(e));
    }
  }
  return (
    <div className="form">
      <h2>Connect via MCP</h2>
      <code>{endpoint}</code>
      <p>
        Use Streamable HTTP and the Authorization header with Bearer followed by
        your token. Keep it private. Generate a replacement after expiry.
      </p>
      <button className="primary" onClick={() => change()}>
        <KeyRound />
        Generate credential
      </button>
      {secret && (
        <>
          <small>Shown only once. Save in your client’s secret store.</small>
          <code>{secret}</code>
          <button
            onClick={() =>
              navigator.clipboard
                .writeText(secret)
                .then(() => tell("Copied"))
                .catch(() => tell("Copy manually"))
            }
          >
            <Copy />
            Copy token
          </button>
          <button onClick={() => show("")}>Hide</button>
        </>
      )}
      {notice}
      {keys.map((k) => (
        <div key={k.id} className="row">
          <small>
            {k.id.slice(0, 8)} ·{" "}
            {k.revoked_at
              ? "Revoked"
              : "Expires " + new Date(k.expires_at).toLocaleString()}
          </small>
          {!k.revoked_at && (
            <button aria-label="Revoke" onClick={() => change(k.id)}>
              <Trash2 />
            </button>
          )}
        </div>
      ))}
      <div className="row">
        <button disabled={page === 1} onClick={() => go(page - 1)}>
          Previous
        </button>
        {page}
        <button disabled={keys.length < 100} onClick={() => go(page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}
