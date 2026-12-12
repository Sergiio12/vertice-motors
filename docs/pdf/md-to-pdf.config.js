const path = require("path");

module.exports = {
  dest: path.resolve(__dirname, "..", "informe-funcionalidades-cliente.pdf"),
  stylesheet: [path.resolve(__dirname, "vertice-report.css")],
  body_class: ["vertice-report"],
  document_title: "VÉRTICE Motors — Informe funcional y de alcance",
  page_media_type: "print",
  launch_options: {
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  },
  pdf_options: {
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: true,
    headerTemplate: "<div></div>",
    footerTemplate: `<div style="width:100%; padding:0 16mm; font-family: 'Segoe UI', Arial, sans-serif; font-size:8px; color:#66736b; display:flex; justify-content:space-between; align-items:center;">
      <span>VÉRTICE Motors · Informe funcional y de alcance</span>
      <span>Página <span class="pageNumber"></span> de <span class="totalPages"></span></span>
    </div>`,
    margin: { top: "16mm", right: "14mm", bottom: "18mm", left: "14mm" },
  },
};
