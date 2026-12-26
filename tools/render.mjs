import { readFileSync as file } from "node:fs";
const read = (p) => file(p, "utf8"),
  as64 = (p) => file(p).toString("base64");
export function render(replay) {
  const fontPaths = [
    "@fontsource-variable/inter",
    "@fontsource-variable/manrope",
    "@fontsource/ibm-plex-mono",
  ];
  const fonts = fontPaths
    .map(
      (f, i) =>
        "@font-face{font-display:swap;font-family:" +
        ["Inter", "Manrope", "Plex"][i] +
        ";font-weight:" +
        (i === 2 ? "500" : "100 900") +
        ";src:url(data:font/woff2;base64," +
        as64(
          "node_modules/" +
            f +
            "/files/" +
            f.split("/")[1] +
            (i === 2 ? "-latin-500-normal.woff2" : "-latin-wght-normal.woff2"),
        ) +
        ") format('woff2');}",
    )
    .join("");
  const glyphs = {};
  for (const n of "chart-line book-open shield-check wallet history circle-check network chevron-down clock arrow-up-right plus minus circle-help landmark move-right triangle-alert copy panels-top-left arrow-down-left chevron-right external-link lock-keyhole coins refresh-cw x menu arrow-right arrow-left circle-x arrow-left-right sliders-horizontal check arrow-up arrow-down activity receipt receipt-text send play chevron-left vault badge-check download list-filter circle-dot eye layers file-check-2 target arrow-up-down timer repeat-2 sparkles".split(
    " ",
  )) {
    const svg = read("node_modules/lucide-static/icons/" + n + ".svg");
    glyphs[n] = svg.substring(svg.indexOf("<svg")).trim();
  }
  const readSeries = (fileName) => ({
    ticket: JSON.parse(read("evidence/" + fileName + ".json")),
    raw: JSON.parse(read("evidence/" + fileName + "-archive.json")).tx,
  });
  const issuer = {
    ticket: JSON.parse(read("evidence/issuer.json")),
    records: JSON.parse(read("evidence/issuer-archive.json")),
  };
  const archive = {
    issuer,
    consent: {
      ticket: JSON.parse(read("evidence/consent.json")),
      records: JSON.parse(read("evidence/consent-archive.json")),
    },
    weekly: JSON.parse(read("evidence/weekly.json")),
    direct: readSeries("trustline"),
    delivery: readSeries("safe"),
    paths: replay ? as64("evidence/delivery.json.gz") : null,
    proof: JSON.parse(read("evidence/proof.json")),
    raw: JSON.parse(read("evidence/transactions.json")),
    lab: replay ? as64("evidence/lab.json.gz") : null,
    glyphs,
  };
  const notices = [...fontPaths, "lucide-static"]
    .map((p) => read("node_modules/" + p + "/LICENSE"))
    .join("\n");
  return read("web/index.html")
    .replace(
      "/*DATA*/",
      () =>
        "window.VELA=" +
        JSON.stringify(archive).replaceAll("<", "\\u003c") +
        ";",
    )
    .replace(
      "/*STYLE*/",
      () =>
        fonts +
        read("web/style.css").replace("__IMAGE__", as64("web/asset.png")),
    )
    .replace("/*QUOTES*/", () => read("web/quotes.js"))
    .replace(
      "/*APP*/",
      () =>
        read("web/app.js") +
        "\n" +
        read("web/delivery.js") +
        "\n" +
        read("web/issuer.js") +
        "\n" +
        read("web/weekly.js") +
        "\n" +
        read("web/trial.js") +
        "\nroute();document.fonts.ready.then(plot);",
    )
    .replace(
      "</body>",
      () =>
        '<template id="legal">' +
        notices.replaceAll("<", "&lt;") +
        "</template></body>",
    );
}
