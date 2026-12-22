import { bi, pageHead } from "../ui.js?v=202612201311";

export function render() {
  const html = `
  ${pageHead("📘", "Guide", "الدليل")}
  <div class="guide">
  <section class="card"><h2>${bi("How it works", "طريقة العمل")}</h2>
    <ol>
      <li><b>Requests are the only place to type.</b> Pick the request type first: it decides which fields open.</li>
      <li><b>Roles go one per line</b>, as many as needed. Pick from the catalog or type a custom role (risk "Not rated"). Blank legal entity means the employee's own company. On a Remove Role request, the list shows only the roles the employee holds.</li>
      <li><b>Requests arrive approved</b> by the line manager and the department manager. The line manager is taken from the direct manager, and you can change it. Only the ERP Manager decides here: Approved, Rejected or Cancelled. The decision date is filled with today when you pick it.</li>
      <li><b>Do the change in D365 F&amp;O</b>, then press "Mark done in F&amp;O". The done date is filled with today.</li>
      <li><b>Accounts and Role Grants build themselves</b> from completed requests, including emails (first.last@domain of the company).</li>
      <li><b>Access reviews:</b> High-risk roles every 90 days, Normal 180, Low 365 (change it in Lists &amp; Settings). Record one review per employee: keep all roles, or tick the ones to remove and raise a Remove Role request from it.</li>
      <li><b>Reports</b> print on A4 with only the logo and headings. Pick a report, then "Print or save as PDF". If your browser still adds a date or web address, untick "Headers and footers" in its print window.</li>
      <li><b>Excel:</b> in Lists &amp; Settings you can upload a workbook made from the D365 access control template (version 11), and download the records as that same workbook, filled in. The Download to Excel button on each page does the same for only the records your filters and search show, or gives a simple table.</li>
      <li><b>Find an employee:</b> the employee filter on each list takes a name or an Emp No. The title, buttons and filters stay at the top while you scroll.</li>
    </ol>
    <p>The coloured dot on each line sums up its checks: 🔴 a problem to fix, 🟡 a warning, ⏰ open too long or review overdue, 👉 your next step, 🟢 all fine. Point at the dot to read the checks.</p>
  </section>
  <section class="card"><h2>${bi("Security and where the records are", "الأمان ومكان حفظ السجلات")}</h2>
    <ul>
      <li>The site is opened with a PIN. Everyone with the PIN can do everything; there are no separate permissions.</li>
      <li>Records are saved <b>encrypted with the PIN, in this browser only</b>. Nothing is sent to a server, and GitHub never receives your records.</li>
      <li>Another person or computer sees your records only after you send them a backup file (Lists &amp; Settings &gt; Download backup) and they open it with the PIN.</li>
      <li>If this browser's data is cleared, its records are gone. Download a backup regularly and keep it somewhere safe.</li>
      <li>The site locks itself after a while without activity, and you can lock it any time with 🔒 Lock.</li>
      <li>Change the PIN in Lists &amp; Settings: type the current PIN, then the new one twice.</li>
      <li>A downloaded Excel workbook isn't encrypted, so keep it somewhere safe.</li>
    </ul>
  </section>
  </div>`;
  return { html };
}
