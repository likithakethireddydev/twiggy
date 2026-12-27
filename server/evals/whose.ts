/** Names who sent a reply. Twiggy's API stamps every answer with x-request-id, so one without it was written by something in front. */
export function whose(res: Response, body: string): string {
  const h = (n: string) => res.headers.get(n), title = body.match(/<title>([^<]*)/i)?.[1]?.trim();
  const by = h("x-request-id") ? "Twiggy" : h("x-render-routing") ? `Render's own page (${h("x-render-routing")})` : /blocked|attention required|just a moment/i.test(title ?? "") || h("cf-mitigated") ? "the firewall in front of Render"
    : body.trim() === "Internal Server Error" ? "Twiggy's website, which couldn't reach its API" : "an unknown sender in front of Twiggy";
  const ids = ["x-request-id", "rndr-id", "cf-ray", "retry-after"].flatMap((n) => (h(n) ? [`${n} ${h(n)}`] : []));
  return `${res.status} ${h("content-type")?.split(";")[0] ?? "no type"} from ${by}${title ? `, titled "${title.slice(0, 60)}"` : ""} [${ids.join(", ")}]`;
}
/** fetch for an MCP client. A web page becomes an error that says who sent it, instead of a dump of its HTML. */
export const namingFetch = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
  const res = await fetch(url, init);
  if (!res.headers.get("content-type")?.includes("text/html")) return res;
  throw new Error(`A web page came back instead of MCP: ${whose(res, await res.text())}`);
};
