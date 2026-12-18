/** A field people never see or reach. Bots that fill every input are turned away by the server. */
export function Honeypot() {
  return (
    <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
      <label>Company website<input type="text" name="company_site" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
    </div>
  );
}
